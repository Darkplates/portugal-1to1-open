using System;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glColorMask(byte r, byte g, byte b, byte a);
    [DllImport("libGLESv2")] static extern void glDepthFunc(uint comparison);
    [DllImport("libGLESv2")] static extern void glGenVertexArrays(int count, out uint value);
    [DllImport("libGLESv2")] static extern void glBindVertexArray(uint value);
    [DllImport("libGLESv2")] static extern void glDeleteVertexArrays(int count, ref uint value);

    sealed class FrontageMesh : IDisposable
    {
        uint vertices, indices, vao;
        readonly int count, stride;

        static uint Upload(uint target, byte[] bytes)
        {
            uint buffer;
            glGenBuffers(1, out buffer);
            glBindBuffer(target, buffer);
            DetailBufferData(target, new IntPtr(bytes.Length), bytes, 0x88E4);
            return buffer;
        }

        public FrontageMesh(BinaryReader stream, bool normals = false, bool paving = false)
        {
            int vertexCount = stream.ReadInt32();
            count = stream.ReadInt32();
            stride = paving ? 40 : normals ? 24 : 12;
            glGenVertexArrays(1, out vao);
            vertices = Upload(0x8892, stream.ReadBytes(vertexCount * stride));
            indices = Upload(0x8893, stream.ReadBytes(count * 4));
        }

        public void Draw(uint program)
        {
            if (count == 0) return;
            glBindVertexArray(vao);
            int position = glGetAttribLocation(program, "position");
            glBindBuffer(0x8892, vertices);
            glBindBuffer(0x8893, indices);
            glEnableVertexAttribArray((uint)position);
            glVertexAttribPointer((uint)position, 3, 0x1406, 0, stride, IntPtr.Zero);
            int normal = glGetAttribLocation(program, "normal");
            if (stride >= 24 && normal >= 0) {
                glEnableVertexAttribArray((uint)normal);
                glVertexAttribPointer((uint)normal, 3, 0x1406, 0, stride, new IntPtr(12));
            }
            if (stride == 40) {
                int style = glGetAttribLocation(program, "aGroundStyle");
                int edges = glGetAttribLocation(program, "aPavingEdges");
                int fan = glGetAttribLocation(program, "aPavingFan");
                if (style >= 0) {
                    glEnableVertexAttribArray((uint)style);
                    glVertexAttribPointer((uint)style, 1, 0x1406, 0, stride, new IntPtr(24));
                }
                if (edges >= 0) {
                    glEnableVertexAttribArray((uint)edges);
                    glVertexAttribPointer((uint)edges, 2, 0x1406, 0, stride, new IntPtr(28));
                }
                if (fan >= 0) {
                    glEnableVertexAttribArray((uint)fan);
                    glVertexAttribPointer((uint)fan, 1, 0x1406, 0, stride, new IntPtr(36));
                }
            }
            glDrawElements(4, count, 0x1405, IntPtr.Zero);
            glBindVertexArray(0);
        }

        public void Dispose()
        {
            glDeleteBuffers(1, ref vertices);
            glDeleteBuffers(1, ref indices);
            glDeleteVertexArrays(1, ref vao);
        }
    }

    sealed class FrontageTile : IDisposable
    {
        readonly float[] state;
        readonly FrontageMesh terrain, occluders, paving;
        readonly uint[] maps = new uint[2];
        readonly float[][] atlas = new float[2][];
        readonly uint[] masks = new uint[2];
        readonly int[] coverEnabled = new int[2], biomes = new int[2];

        public FrontageTile(BinaryReader stream, bool cover, bool paintPaving)
        {
            state = ReadDetailFloats(stream, 12);
            terrain = new FrontageMesh(stream, true);
            occluders = new FrontageMesh(stream);
            if (paintPaving) paving = new FrontageMesh(stream, true, true);
            for (int i = 0; i < maps.Length; i++) {
                int width = stream.ReadInt32(), height = stream.ReadInt32(), frontage = stream.ReadInt32();
                atlas[i] = new[] { (float)width / height, width == height ? 0f : 1f / width, (float)frontage };
                glGenTextures(1, out maps[i]);
                glActiveTexture(0x84C2);
                glBindTexture(0x0DE1, maps[i]);
                glTexImage2D(0x0DE1, 0, 0x8C43, width, height, 0, 0x1908, 0x1401, stream.ReadBytes(width * height * 4));
                ConfigureTexture(0x0DE1, 0x812F);
                glGenerateMipmap(0x0DE1);
                glTexParameteri(0x0DE1, 0x2801, 0x2703);
            }
            if (cover) for (int i = 0; i < masks.Length; i++) {
                int side = stream.ReadInt32();
                coverEnabled[i] = stream.ReadInt32();
                biomes[i] = stream.ReadInt32();
                if (side == 0) continue;
                masks[i] = Texture2D(0, side, side, stream.ReadBytes(side * side * 4));
                ConfigureTexture(0x0DE1, 0x812F);
                glTexParameteri(0x0DE1, 0x2800, 0x2600);
                glTexParameteri(0x0DE1, 0x2801, 0x2600);
            }
        }

        public bool HasSettledAtlas(int side) { return atlas[side][1] > 0; }

        public void DrawPaving(uint program)
        {
            glUniform3f(Uniform(program, "testOffset"), state[0], state[1], state[2]);
            glUniform2f(Uniform(program, "aGroundOrigin"), state[3] / 512f, state[4] / 512f);
            glUniform1f(Uniform(program, "uIslandPavingZone"), state[6]);
            glUniform1f(Uniform(program, "uPavingLaidDetail"), 1);
            paving.Draw(program);
        }

        public void Draw(uint program, int side, bool depthOnly, bool cover)
        {
            glUniform3f(Uniform(program, "testOffset"), state[0], state[1], state[2]);
            if (depthOnly) {
                occluders.Draw(program);
                return;
            }
            glUniform4f(Uniform(program, "lsTile"), state[3], state[4], state[5], biomes[side]);
            glUniform1f(Uniform(program, "lsZone"), state[6]);
            glUniform3f(Uniform(program, "uGroundZoneFrame"), state[3], state[4], state[6]);
            glUniform4f(Uniform(program, "lsDetailPhase"), state[7], state[8], state[9], state[10]);
            glUniform1f(Uniform(program, "lsDetailEnabled"), cover ? coverEnabled[side] : state[11]);
            if (cover) {
                glUniform1f(Uniform(program, "lsMaskEnabled"), coverEnabled[side]);
                glActiveTexture(0x84C0);
                glBindTexture(0x0DE1, masks[side]);
            }
            glUniform2f(Uniform(program, "uSettledAtlas"), atlas[side][0], atlas[side][1]);
            glUniform1f(Uniform(program, "uSettledFrontageSide"), atlas[side][2]);
            if (atlas[side][1] > 0) {
                float width = 1 / atlas[side][1];
                int extra = (int)Math.Round(width / atlas[side][0] - width - 80 - atlas[side][2]);
                glUniform1f(Uniform(program, "uGroundCourtSide"), extra == 257 ? 256 : 0);
            }
            glActiveTexture(0x84C2);
            glBindTexture(0x0DE1, maps[side]);
            terrain.Draw(program);
        }

        public void Dispose()
        {
            terrain.Dispose();
            occluders.Dispose();
            if (paving != null) paving.Dispose();
            for (int i = 0; i < maps.Length; i++) glDeleteTextures(1, ref maps[i]);
            for (int i = 0; i < masks.Length; i++) if (masks[i] != 0) glDeleteTextures(1, ref masks[i]);
        }
    }

    public static void RunFrontage(string angleDirectory, string sources, int detailSide, int width, int height, bool cover,
        bool measure = true, bool paintPaving = false)
    {
        System.Threading.Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture;
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false,
            (programs, directory) => {
                uint framebuffer, depth;
                glGenFramebuffers(1, out framebuffer);
                glBindFramebuffer(0x8D40, framebuffer);
                Attach(FloatTexture(7, width, height, false, true));
                glGenRenderbuffers(1, out depth);
                glBindRenderbuffer(0x8D41, depth);
                glRenderbufferStorage(0x8D41, 0x81A6, width, height);
                glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depth);
                CheckGl("frontage framebuffer");
                glEnable(0x0B71);
                glDepthFunc(0x0203);
                Texture2D(3, detailSide, detailSide, File.ReadAllBytes(Path.Combine(directory, "detail.rgba")));
                glGenerateMipmap(0x0DE1);
                glTexParameteri(0x0DE1, 0x2801, 0x2703);
                uint neutralArray;
                glGenTextures(1, out neutralArray);
                glActiveTexture(0x84C4);
                glBindTexture(0x8C1A, neutralArray);
                ConfigureTexture(0x8C1A, 0x812F);
                glTexImage3D(0x8C1A, 0, 0x8058, 1, 1, 1, 0, 0x1908, 0x1401, new byte[4]);
                glViewport(0, 0, width, height);
                glClearColor(0, 0, 0, 0);
                foreach (string pose in Directory.GetFiles(directory, "*.pose")) {
                    string name = Path.GetFileNameWithoutExtension(pose);
                    using (var stream = new BinaryReader(File.OpenRead(pose))) {
                        var tiles = new FrontageTile[stream.ReadInt32()];
                        var view = ReadDetailFloats(stream, 16);
                        var projection = ReadDetailFloats(stream, 16);
                        float season = stream.ReadSingle();
                        for (int i = 0; i < tiles.Length; i++) tiles[i] = new FrontageTile(stream, cover, paintPaving);
                        Action<uint> configure = program => {
                            glUseProgram(program);
                            glUniformMatrix4fv(Uniform(program, "viewMatrix"), 1, 0, view);
                            glUniformMatrix4fv(Uniform(program, "projectionMatrix"), 1, 0, projection);
                            glUniform1i(Uniform(program, "map"), 2);
                            glUniform1i(Uniform(program, "lsMask"), 0);
                            glUniform1i(Uniform(program, "lsDetailMap"), 3);
                            glUniform1i(Uniform(program, "oCoastPages"), 4);
                            glUniform1i(Uniform(program, "oCoastShore"), 4);
                            glUniform1f(Uniform(program, "lsQuality"), 2);
                            glUniform1f(Uniform(program, "uSettledSeason"), season);
                            glUniform1f(Uniform(program, "lsSeason"), season);
                        };
                        var pair = new[] { programs["before"], programs["after"] };
                        var plain = cover ? new[] { programs["before-plain"], programs["after-plain"] } : pair;
                        uint occluder = programs["depth"];
                        Action<int, bool> drawTerrain = (side, settled) => {
                            uint program = settled ? pair[side] : plain[side];
                            foreach (var tile in tiles)
                                if (!cover || tile.HasSettledAtlas(side) == settled) tile.Draw(program, side, false, cover);
                        };
                        Action<int> draw = side => {
                            glClear(0x4100);
                            glColorMask(0, 0, 0, 0);
                            configure(occluder);
                            foreach (var tile in tiles) tile.Draw(occluder, side, true, cover);
                            glColorMask(1, 1, 1, 1);
                            configure(pair[side]);
                            drawTerrain(side, true);
                            if (cover) {
                                configure(plain[side]);
                                drawTerrain(side, false);
                            }
                            if (paintPaving) {
                                uint program = programs[side == 0 ? "paving-before" : "paving-after"];
                                configure(program);
                                foreach (var tile in tiles) tile.DrawPaving(program);
                            }
                        };
                        try {
                            for (int side = 0; side < pair.Length; side++) {
                                draw(side);
                                SaveFloatPixels(Path.Combine(directory, name + "-" + side + ".rgba"), width, height);
                            }
                            if (measure && (cover || name == "castelo-de-vide-eye" || name == "s-santarem" || name == "s-braganca-cidadela")) {
                                // Compare the same terrain pixels after the untimed occluder prepass.
                                draw(0);
                                foreach (bool settled in cover ? new[] { true, false } : new[] { true }) {
                                    if (cover && !Array.Exists(tiles, tile => tile.HasSettledAtlas(0) == settled)) continue;
                                    var programsForLayout = settled ? pair : plain;
                                    var label = cover ? name + (settled ? " settled" : " plain") : name;
                                    // Equal-depth terrain fragments pass after the first timed draw.
                                    TimeDetail(label, side => configure(programsForLayout[side]), side => drawTerrain(side, settled));
                                }
                            }
                            CheckGl(name);
                        }
                        finally { foreach (var tile in tiles) tile.Dispose(); }
                    }
                }
            });
    }
}
