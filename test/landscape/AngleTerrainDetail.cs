using System;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glDrawElements(uint mode, int count, uint type, IntPtr indices);
    [DllImport("libGLESv2")] static extern void glGenRenderbuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glBindRenderbuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern void glRenderbufferStorage(uint target, uint format, int width, int height);
    [DllImport("libGLESv2")] static extern void glFramebufferRenderbuffer(uint target, uint attachment, uint type, uint buffer);
    [DllImport("libGLESv2")] static extern void glDeleteBuffers(int count, ref uint buffer);
    [DllImport("libGLESv2")] static extern void glDeleteTextures(int count, ref uint texture);
    [DllImport("libGLESv2", EntryPoint = "glBufferData")] static extern void DetailBufferData(uint target, IntPtr size, byte[] data, uint usage);

    delegate void DetailGenQueries(int count, out uint query);
    delegate void DetailDeleteQueries(int count, ref uint query);
    delegate void DetailBeginQuery(uint target, uint query);
    delegate void DetailEndQuery(uint target);
    delegate void DetailQueryResult(uint query, uint key, out ulong value);

    sealed class DetailTile : IDisposable
    {
        const uint array = 0x8892, element = 0x8893, texture2D = 0x0DE1;
        uint vertices, indices, mask, granite, bitmap, volcanic;
        readonly int count, side, graniteSide, volcanicSide, vertexStride;
        readonly float[] state;

        readonly int drainageSide, drainageRows;
        readonly float rowShift;

        public DetailTile(BinaryReader stream, bool hero = false, bool summit = false)
        {
            state = ReadDetailFloats(stream, hero ? 15 : 12);
            int vertexCount = stream.ReadInt32();
            count = stream.ReadInt32();
            side = stream.ReadInt32();
            graniteSide = stream.ReadInt32();
            int bitmapSide = stream.ReadInt32();
            vertexStride = hero && state[12] < 0 ? 36 : 24;
            vertices = Buffer(array, stream.ReadBytes(vertexCount * vertexStride));
            indices = Buffer(element, stream.ReadBytes(count * 4));
            drainageSide = summit ? stream.ReadInt32() : 0;
            if (side > 0) {
                rowShift = (float)Math.Log(side, 2);
                drainageRows = (drainageSide * drainageSide + 4 * side - 1) / (4 * side);
                int rows = side + 2 * drainageRows;
                mask = Texture2D(0, side, rows, stream.ReadBytes(side * rows * 4));
                ConfigureTexture(texture2D, 0x812F);
                glTexParameteri(texture2D, 0x2800, 0x2600);
                glTexParameteri(texture2D, 0x2801, 0x2600);
            }
            if (graniteSide > 0) {
                granite = Texture2D(1, graniteSide, graniteSide, stream.ReadBytes(graniteSide * graniteSide * 4));
                ConfigureTexture(texture2D, 0x812F);
                glGenerateMipmap(texture2D);
                glTexParameteri(texture2D, 0x2801, 0x2703);
            }
            bitmap = Texture2D(2, bitmapSide, bitmapSide, stream.ReadBytes(bitmapSide * bitmapSide * 4));
            ConfigureTexture(texture2D, 0x812F);
            if (hero) {
                volcanicSide = stream.ReadInt32();
                if (volcanicSide > 0) {
                    volcanic = Texture2D(3, volcanicSide, volcanicSide, stream.ReadBytes(volcanicSide * volcanicSide * 4));
                    ConfigureTexture(texture2D, 0x812F);
                    glGenerateMipmap(texture2D);
                    glTexParameteri(texture2D, 0x2801, 0x2703);
                }
            }
        }

        static uint Buffer(uint target, byte[] bytes)
        {
            uint id;
            glGenBuffers(1, out id);
            glBindBuffer(target, id);
            DetailBufferData(target, new IntPtr(bytes.Length), bytes, 0x88E4);
            return id;
        }

        public void Draw(uint program, int position, int normal, uint excluded, int version = 0)
        {
            glBindBuffer(array, vertices);
            glBindBuffer(element, indices);
            glEnableVertexAttribArray((uint)position);
            glEnableVertexAttribArray((uint)normal);
            glVertexAttribPointer((uint)position, 3, 0x1406, 0, vertexStride, IntPtr.Zero);
            glVertexAttribPointer((uint)normal, 3, 0x1406, 0, vertexStride, new IntPtr(12));
            if (vertexStride == 36) {
                glEnableVertexAttribArray(2);
                glVertexAttribPointer(2, 3, 0x1406, 0, vertexStride, new IntPtr(24));
            }
            glActiveTexture(0x84C0); glBindTexture(texture2D, excluded == 0 ? mask : excluded);
            glActiveTexture(0x84C1); glBindTexture(texture2D, granite);
            glActiveTexture(0x84C2); glBindTexture(texture2D, bitmap);
            glUniform3f(Uniform(program, "testOffset"), state[0], state[1], state[2]);
            glUniform4f(Uniform(program, "lsTile"), state[3], state[4], state[5], state[6]);
            glUniform1f(Uniform(program, "lsZone"), state[7]);
            glUniform1f(Uniform(program, "lsCoverRowShift"), rowShift);
            if (state[7] == 1) glUniform2f(Uniform(program, "lsDrainage"), side + version * drainageRows, drainageSide);
            glUniform4f(Uniform(program, "lsDetailPhase"), state[8], state[9], state[10], state[11]);
            glUniform1f(Uniform(program, "lsDetailEnabled"), side > 0 && state.Length == 12 ? 1 : 0);
            glUniform1f(Uniform(program, "lsMaskEnabled"), side > 0 ? 1 : 0);
            glUniform1f(Uniform(program, "lsGraniteSide"), graniteSide);
            if (state.Length > 12) {
                glUniform1i(Uniform(program, "lsGraniteCover"), 1);
                glActiveTexture(0x84C3);
                glBindTexture(texture2D, volcanic);
                glUniform1i(Uniform(program, "lsCliffCover"), 3);
                glUniform2f(Uniform(program, "lsCliffOrigin"), state[3], -state[4]);
                glUniform2f(Uniform(program, "testZoneOrigin"), state[3], -state[4]);
                glUniform2f(Uniform(program, "lsCliffCoverSize"), state[5], volcanicSide);
                glUniform1f(Uniform(program, "lsVolcanicEnabled"), state[12]);
                glUniform1f(Uniform(program, "lsVolcanicMarine"), state[13]);
                glUniform1f(Uniform(program, "lsAzoresSea"), state[14]);
            }
            glDrawElements(4, count, 0x1405, IntPtr.Zero);
        }

        public void Dispose()
        {
            glDeleteBuffers(1, ref vertices);
            glDeleteBuffers(1, ref indices);
            glDeleteTextures(1, ref mask);
            glDeleteTextures(1, ref granite);
            glDeleteTextures(1, ref bitmap);
            if (volcanic != 0) glDeleteTextures(1, ref volcanic);
        }
    }

    static float[] ReadDetailFloats(BinaryReader stream, int count)
    {
        var values = new float[count];
        for (int i = 0; i < count; i++) values[i] = stream.ReadSingle();
        return values;
    }

    public static void RunTerrainDetail(string angleDirectory, string sources, int detailSide)
    {
        System.Threading.Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture;
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false,
            (programs, directory) => {
                const int width = 2560, height = 1440;
                uint framebuffer, depth;
                glGenFramebuffers(1, out framebuffer);
                glBindFramebuffer(0x8D40, framebuffer);
                Attach(FloatTexture(7, width, height));
                glGenRenderbuffers(1, out depth);
                glBindRenderbuffer(0x8D41, depth);
                glRenderbufferStorage(0x8D41, 0x81A6, width, height);
                glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depth);
                if (glCheckFramebufferStatus(0x8D40) != 0x8CD5) throw new InvalidOperationException("Terrain framebuffer incomplete");
                glEnable(0x0B71);
                uint detail = Texture2D(3, detailSide, detailSide, File.ReadAllBytes(Path.Combine(directory, "detail.rgba")));
                glGenerateMipmap(0x0DE1);
                glTexParameteri(0x0DE1, 0x2801, 0x2703);
                string beforeAtlas = Path.Combine(directory, "detail-before.rgba");
                uint beforeDetail = detail;
                if (File.Exists(beforeAtlas)) {
                    beforeDetail = Texture2D(3, detailSide, detailSide, File.ReadAllBytes(beforeAtlas));
                    glGenerateMipmap(0x0DE1);
                    glTexParameteri(0x0DE1, 0x2801, 0x2703);
                }
                uint noCover = Texture2D(0, 1, 1, new byte[] { 25, 0, 0, 0 });
                glClearColor(0, 0, 0, 0);

                foreach (string pose in Directory.GetFiles(directory, "*.pose")) {
                    string name = Path.GetFileNameWithoutExtension(pose);
                    using (var stream = new BinaryReader(File.OpenRead(pose))) {
                        var tiles = new DetailTile[stream.ReadInt32()];
                        var view = ReadDetailFloats(stream, 16);
                        var projection = ReadDetailFloats(stream, 16);
                        var sun = ReadDetailFloats(stream, 3);
                        var right = ReadDetailFloats(stream, 3);
                        float season = stream.ReadSingle();
                        for (int i = 0; i < tiles.Length; i++) tiles[i] = new DetailTile(stream);
                        try {
                            string[] names = { "before", "after" };
                            var pair = new[] { programs[names[0]], programs[names[1]] };
                            var locations = Array.ConvertAll(pair, program => new[] {
                                glGetAttribLocation(program, "position"), glGetAttribLocation(program, "normal") });
                            Action<int, float> configure = (side, move) => {
                                uint program = pair[side];
                                glUseProgram(program);
                                glUniformMatrix4fv(Uniform(program, "viewMatrix"), 1, 0, view);
                                glUniformMatrix4fv(Uniform(program, "projectionMatrix"), 1, 0, projection);
                                glUniform3f(Uniform(program, "testMove"), right[0] * move, right[1] * move, right[2] * move);
                                glUniform3f(Uniform(program, "testSun"), sun[0], sun[1], sun[2]);
                                glUniform1i(Uniform(program, "lsMask"), 0);
                                glUniform1i(Uniform(program, "lsGraniteCover"), 1);
                                glUniform1i(Uniform(program, "testGround"), 2);
                                glUniform1i(Uniform(program, "lsDetailMap"), 3);
                                glActiveTexture(0x84C3);
                                glBindTexture(0x0DE1, side == 0 ? beforeDetail : detail);
                                glUniform1f(Uniform(program, "lsQuality"), 2);
                                glUniform1f(Uniform(program, "lsSeason"), season);
                            };
                            uint excluded = 0;
                            Action<int> draw = side => {
                                glClear(0x4100);
                                foreach (var tile in tiles) tile.Draw(pair[side], locations[side][0], locations[side][1], excluded);
                            };
                            glViewport(0, 0, width / 2, height / 2);
                            for (int side = 0; side < pair.Length; side++) for (int shift = 0; shift < 2; shift++) {
                                configure(side, 0.5f * shift);
                                draw(side);
                                SaveFloatPixels(Path.Combine(directory, name + "-" + names[side] + "-" + shift + ".rgba"),
                                    width / 2, height / 6);
                            }
                            if (name == "alentejo-field-eye") {
                                const int controlWidth = 640, controlHeight = 360;
                                glViewport(0, 0, controlWidth, controlHeight);
                                CompareDetail("far", controlWidth, controlHeight, side => {
                                    configure(side, 0);
                                    glUniform3f(Uniform(pair[side], "testMove"), 0, 75, 0);
                                    draw(side);
                                });
                                excluded = noCover;
                                CompareDetail("paved mask", controlWidth, controlHeight, side => {
                                    configure(side, 0);
                                    draw(side);
                                });
                                excluded = 0;
                            }
                            glViewport(0, 0, width, height);
                            TimeDetail(name, side => configure(side, 0), draw);
                            CheckGl(name);
                        }
                        finally { foreach (var tile in tiles) if (tile != null) tile.Dispose(); }
                    }
                }
            });
    }

    static void CompareDetail(string label, int width, int height, Action<int> draw)
    {
        var a = new float[width * height * 4];
        var b = new float[a.Length];
        for (int side = 0; side < 2; side++) {
            draw(side);
            var handle = GCHandle.Alloc(side == 0 ? a : b, GCHandleType.Pinned);
            try { glReadPixels(0, 0, width, height, 0x1908, 0x1406, handle.AddrOfPinnedObject()); }
            finally { handle.Free(); }
        }
        int terrain = 0, changed = 0;
        for (int i = 0; i < a.Length; i += 4) {
            if (a[i + 3] <= 0) continue;
            terrain++;
            if (a[i] != b[i] || a[i + 1] != b[i + 1] || a[i + 2] != b[i + 2]) changed++;
        }
        Console.WriteLine("{0}: {1} of {2} terrain pixels changed", label, changed, terrain);
        if (terrain == 0 || changed != 0) throw new InvalidOperationException("Terrain detail affected the " + label + " control");
    }

    static T DetailProc<T>(string name) where T : class
    {
        var pointer = eglGetProcAddress(name);
        if (pointer == IntPtr.Zero) throw new NotSupportedException("ANGLE is missing " + name);
        return (T)(object)Marshal.GetDelegateForFunctionPointer(pointer, typeof(T));
    }

    static double TimeDetail(string name, Action<int> configure, Action<int> draw)
    {
        const uint elapsed = 0x88BF;
        const int rounds = 24, batch = 4;
        var create = DetailProc<DetailGenQueries>("glGenQueriesEXT");
        var begin = DetailProc<DetailBeginQuery>("glBeginQueryEXT");
        var end = DetailProc<DetailEndQuery>("glEndQueryEXT");
        var read = DetailProc<DetailQueryResult>("glGetQueryObjectui64vEXT");
        var delete = DetailProc<DetailDeleteQueries>("glDeleteQueriesEXT");
        var samples = new[] { new double[rounds], new double[rounds] };
        var deltas = new double[rounds];
        for (int round = -6; round < rounds; round++) {
            int disjoint;
            glGetIntegerv(0x8FBB, out disjoint);
            for (int order = 0; order < 2; order++) {
                int side = (round ^ order) & 1;
                configure(side);
                uint query;
                create(1, out query);
                begin(elapsed, query);
                for (int i = 0; i < batch; i++) draw(side);
                end(elapsed);
                ulong result;
                read(query, 0x8866, out result);
                delete(1, ref query);
                if (round >= 0) samples[side][round] = result / (batch * 1e6);
            }
            if (round >= 0) {
                glGetIntegerv(0x8FBB, out disjoint);
                if (disjoint != 0) throw new InvalidOperationException("Disjoint ANGLE timer at " + name);
                deltas[round] = samples[1][round] - samples[0][round];
            }
        }
        Array.Sort(deltas);
        foreach (var sample in samples) Array.Sort(sample);
        double p50Before = (samples[0][11] + samples[0][12]) * 0.5;
        double p50After = (samples[1][11] + samples[1][12]) * 0.5;
        Console.WriteLine("{0}: GPU ms p50/p95 before {1:F3}/{2:F3}, after {3:F3}/{4:F3}, paired delta p50/p95 {5:F3}/{6:F3}",
            name, p50Before, samples[0][22], p50After, samples[1][22], (deltas[11] + deltas[12]) * 0.5, deltas[22]);
        return deltas[22];
    }
}
