using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glDeleteVertexArrays(int count, ref uint array);

    static readonly string[] WoodlandAttributes = {
        "position", "normal", "color", "aLandscapePart", "aLandscapeInstance", "aLandscapeCrownColor",
        "aLandscapeTorBase", "aLandscapeTorNormal", "aWoodlandEnd",
        "aCrownLight", "aTreeSurface", "aTreeSeasonPart", "aTreeWinterPart",
        "aCrownPositionDelta", "aCrownNormalDelta", "aCrownLeaf", "instanceMatrix"
    };

    static readonly string[] WoodlandPrograms = { "scatter", "scrub", "legacy", "woodland", "deciduous", "props", "props-deciduous" };

    sealed class WoodlandDraw : IDisposable
    {
        readonly List<uint> buffers = new List<uint>();
        readonly int vertices, indices, instances, atlas;
        uint vao;
        public readonly uint Program;
        public readonly bool Cull;

        public WoodlandDraw(BinaryReader stream, Dictionary<string, uint> programs, int version)
        {
            int kind = stream.ReadInt32();
            string suffix = version == 0 && kind >= 2 && kind <= 4 ? "-before" : "";
            Program = programs[WoodlandPrograms[kind] + suffix];
            Cull = kind >= 3;
            atlas = stream.ReadInt32();
            vertices = stream.ReadInt32();
            indices = stream.ReadInt32();
            instances = stream.ReadInt32();
            int attributes = stream.ReadInt32();
            glGenVertexArrays(1, out vao);
            glBindVertexArray(vao);
            for (int i = 0; i < attributes; i++) {
                string name = WoodlandAttributes[stream.ReadInt32()];
                int size = stream.ReadInt32(), divisor = stream.ReadInt32();
                byte[] data = stream.ReadBytes((divisor == 0 ? vertices : instances) * size * 4);
                int slot = glGetAttribLocation(Program, name);
                if (slot < 0) continue;
                Upload(0x8892, data);
                int columns = size == 16 ? 4 : 1;
                for (int col = 0; col < columns; col++) {
                    uint location = (uint)(slot + col);
                    glEnableVertexAttribArray(location);
                    glVertexAttribPointer(location, size / columns, 0x1406, 0, size * 4, (IntPtr)(col * 16));
                    glVertexAttribDivisor(location, (uint)divisor);
                }
            }
            if (indices > 0) Upload(0x8893, stream.ReadBytes(indices * 2));
            glBindVertexArray(0);
        }

        void Upload(uint target, byte[] bytes)
        {
            uint buffer;
            glGenBuffers(1, out buffer);
            glBindBuffer(target, buffer);
            DetailBufferData(target, (IntPtr)bytes.Length, bytes, 0x88E4);
            buffers.Add(buffer);
        }

        public void Draw()
        {
            glUniform1i(Uniform(Program, "tPropLeafClusters"), atlas);
            glBindVertexArray(vao);
            if (indices > 0) glDrawElementsInstanced(4, indices, 0x1403, IntPtr.Zero, instances);
            else glDrawArraysInstanced(4, 0, vertices, instances);
        }

        public void Dispose()
        {
            glDeleteVertexArrays(1, ref vao);
            foreach (uint value in buffers) {
                uint buffer = value;
                glDeleteBuffers(1, ref buffer);
            }
        }
    }

    static void SaveWoodlandPixels(string path, int width, int height)
    {
        byte[] pixels = new byte[width * height * 4];
        var handle = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        try { glReadPixels(0, 0, width, height, 0x1908, 0x1401, handle.AddrOfPinnedObject()); }
        finally { handle.Free(); }
        File.WriteAllBytes(path, pixels);
    }

    static void WoodlandTexture(string sources, string file, int unit, int side, bool repeat)
    {
        Texture2D(unit, side, side, File.ReadAllBytes(Path.Combine(sources, file)));
        ConfigureTexture(0x0DE1, repeat ? 0x2901 : 0x812F);
        glTexParameteri(0x0DE1, 0x2801, 0x2703);
        glGenerateMipmap(0x0DE1);
    }

    public static void RunWoodland(string angle, string sources, int detailSide, bool summit)
    {
        System.Threading.Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture;
        RunWithProfile(angle, sources, false, 0, 0, false, 0, false, false, false, (programs, directory) => {
            const int width = 2560, height = 1440;
            uint framebuffer, depth;
            glGenFramebuffers(1, out framebuffer);
            glBindFramebuffer(0x8D40, framebuffer);
            Attach(Texture2D(7, width, height, null));
            glGenRenderbuffers(1, out depth);
            glBindRenderbuffer(0x8D41, depth);
            glRenderbufferStorage(0x8D41, 0x81A6, width, height);
            glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depth);
            Check(glCheckFramebufferStatus(0x8D40) == 0x8CD5, "Woodland framebuffer");
            WoodlandTexture(directory, "detail.rgba", 3, detailSide, true);
            WoodlandTexture(directory, "atlas-256.rgba", 4, 256, false);
            WoodlandTexture(directory, "atlas-128.rgba", 5, 128, false);
            glEnable(0x0B71);
            glClearColor(0.65f, 0.74f, 0.86f, 1);
            bool withinBudget = true;
            foreach (string pose in Directory.GetFiles(directory, "*.woodland")) {
                string name = Path.GetFileNameWithoutExtension(pose);
                using (var stream = new BinaryReader(File.OpenRead(pose))) {
                    var view = ReadDetailFloats(stream, 16);
                    var projection = ReadDetailFloats(stream, 16);
                    var viewSun = ReadDetailFloats(stream, 3);
                    var sun = ReadDetailFloats(stream, 3);
                    float h = stream.ReadSingle(), zone = stream.ReadSingle();
                    var overlaps = ReadDetailFloats(stream, 2);
                    var tiles = new DetailTile[stream.ReadInt32()];
                    var batches = new WoodlandDraw[2][];
                    try {
                        for (int i = 0; i < tiles.Length; i++) tiles[i] = new DetailTile(stream, false, summit);
                        for (int version = 0; version < batches.Length; version++) {
                            batches[version] = new WoodlandDraw[stream.ReadInt32()];
                            for (int i = 0; i < batches[version].Length; i++)
                                batches[version][i] = new WoodlandDraw(stream, programs, version);
                        }
                        float overlap = 0;
                        Action<uint> configure = program => {
                            glUseProgram(program);
                            glUniformMatrix4fv(Uniform(program, "viewMatrix"), 1, 0, view);
                            glUniformMatrix4fv(Uniform(program, "projectionMatrix"), 1, 0, projection);
                            glUniform3f(Uniform(program, "testSun"), viewSun[0], viewSun[1], viewSun[2]);
                            glUniform3f(Uniform(program, "lsSunDirection"), sun[0], sun[1], sun[2]);
                            glUniform3f(Uniform(program, "cameraPosition"), 0, h, 0);
                            glUniform1f(Uniform(program, "uTreeMainland"), zone == 0 ? 1 : 0);
                            glUniform1f(Uniform(program, "lsSeason"), 0.47f);
                            glUniform1f(Uniform(program, "uTreeSeason"), 0.47f);
                            glUniform1f(Uniform(program, "uPropCrownTime"), 3f);
                            glUniform1f(Uniform(program, "uWoodlandOverlap"), overlap);
                            glUniform1f(Uniform(program, "uWoodlandProgress"), 1);
                        };
                        bool scatterOnly = false;
                        Action<int> draw = version => {
                            uint ground = programs[version == 0 ? "ground-before" : "ground"];
                            overlap = overlaps[version];
                            glBindVertexArray(0);
                            glDisable(0x0B44);
                            glClear(0x4100);
                            configure(ground);
                            glUniform1i(Uniform(ground, "lsMask"), 0);
                            glUniform1i(Uniform(ground, "lsGraniteCover"), 1);
                            glUniform1i(Uniform(ground, "lsDetailMap"), 3);
                            glUniform1f(Uniform(ground, "lsQuality"), 2);
                            // The terrain harness fixes position and normal at locations 0 and 1.
                            if (!scatterOnly) foreach (var tile in tiles) tile.Draw(ground, 0, 1, 0, version);
                            uint last = ground;
                            foreach (var batch in batches[version]) {
                                if (last != batch.Program) {
                                    configure(batch.Program);
                                    if (batch.Cull) glEnable(0x0B44);
                                    else glDisable(0x0B44);
                                    last = batch.Program;
                                }
                                batch.Draw();
                            }
                        };
                        glViewport(0, 0, width / 2, height / 2);
                        for (int version = 0; version < batches.Length; version++) {
                            draw(version);
                            SaveWoodlandPixels(Path.Combine(directory, name + "-" + version + ".rgba"), width / 2, height / 2);
                        }
                        bool grove = name.StartsWith("ru-") || name.StartsWith("is-");
                        if (name.StartsWith("f-") || grove || summit) {
                            glViewport(0, 0, width, height);
                            // Measure scheduling noise with identical draws. Never subtract it from the gate.
                            if (summit) TimeDetail(name + " A/A", _ => { }, _ => draw(0));
                            double p95 = TimeDetail(name, _ => { }, draw);
                            if (p95 > (summit ? 0.2 : grove ? 0.8 : 1.0)) withinBudget = false;
                            if (summit && zone == 0) {
                                // Monsanto changes only the instanced rocks. Include even the ones
                                // normally hidden by terrain to time the scatter pass in isolation.
                                scatterOnly = true;
                                TimeDetail(name + " scatter A/A", _ => { }, _ => draw(0));
                                if (TimeDetail(name + " scatter", _ => { }, draw) > 0.2) withinBudget = false;
                            }
                        }
                        CheckGl(name);
                    }
                    finally {
                        foreach (var tile in tiles) if (tile != null) tile.Dispose();
                        foreach (var version in batches) if (version != null)
                            foreach (var batch in version) if (batch != null) batch.Dispose();
                    }
                }
            }
            Check(withinBudget, "Integrated woodland GPU delta at High, 1440p");
        });
    }
}
