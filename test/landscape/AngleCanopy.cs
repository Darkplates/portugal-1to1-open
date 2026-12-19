using System;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glVertexAttribDivisor(uint index, uint divisor);
    [DllImport("libGLESv2")] static extern void glDrawArraysInstanced(uint mode, int first, int count, int instances);
    [DllImport("libGLESv2")] static extern void glRenderbufferStorageMultisample(uint target, int samples, uint format, int width, int height);
    [DllImport("libGLESv2")] static extern void glBlitFramebuffer(int sx0, int sy0, int sx1, int sy1,
        int dx0, int dy0, int dx1, int dy1, uint mask, uint filter);

    static uint CanopyTarget(int samples, int width, int height, bool withDepth)
    {
        uint target, color;
        glGenFramebuffers(1, out target);
        glBindFramebuffer(0x8D40, target);
        glGenRenderbuffers(1, out color);
        glBindRenderbuffer(0x8D41, color);
        glRenderbufferStorageMultisample(0x8D41, samples, 0x8058, width, height);
        glFramebufferRenderbuffer(0x8D40, 0x8CE0, 0x8D41, color);
        if (withDepth) {
            uint depth;
            glGenRenderbuffers(1, out depth);
            glBindRenderbuffer(0x8D41, depth);
            glRenderbufferStorageMultisample(0x8D41, samples, 0x81A6, width, height);
            glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depth);
        }
        if (glCheckFramebufferStatus(0x8D40) != 0x8CD5) throw new InvalidOperationException("Incomplete canopy MSAA FBO");
        return target;
    }

    static void SaveCanopyCrop(string path, int width, int height)
    {
        byte[] pixels = new byte[width * height * 4];
        var handle = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        try { glReadPixels(0, 0, width, height, 0x1908, 0x1401, handle.AddrOfPinnedObject()); }
        finally { handle.Free(); }
        File.WriteAllBytes(path, pixels);
    }

    sealed class CanopyBatch : IDisposable
    {
        uint geometry, transforms;
        readonly int vertices, instances, instanceFloats, vertexStride;
        public readonly bool ScrubProgram;

        public CanopyBatch(BinaryReader stream, bool morph = false)
        {
            vertices = stream.ReadInt32();
            instances = stream.ReadInt32();
            instanceFloats = stream.ReadInt32();
            ScrubProgram = stream.ReadInt32() != 0;
            vertexStride = morph ? 64 : 40;
            geometry = Upload(stream.ReadBytes(vertices * vertexStride));
            transforms = Upload(stream.ReadBytes(instances * instanceFloats * 4));
        }

        static uint Upload(byte[] data)
        {
            uint buffer;
            glGenBuffers(1, out buffer);
            glBindBuffer(0x8892, buffer);
            DetailBufferData(0x8892, (IntPtr)data.Length, data, 0x88E4);
            return buffer;
        }

        public void Draw(uint program)
        {
            glBindBuffer(0x8892, geometry);
            Attribute(glGetAttribLocation(program, "position"), 3, vertexStride, 0, 0);
            Attribute(glGetAttribLocation(program, "normal"), 3, vertexStride, 12, 0);
            Attribute(glGetAttribLocation(program, "color"), 3, vertexStride, 24, 0);
            Attribute(glGetAttribLocation(program, "aLandscapePart"), 1, vertexStride, 36, 0);
            if (vertexStride > 40) {
                Attribute(glGetAttribLocation(program, "aLandscapeTorBase"), 3, vertexStride, 40, 0);
                Attribute(glGetAttribLocation(program, "aLandscapeTorNormal"), 3, vertexStride, 52, 0);
            }
            glBindBuffer(0x8892, transforms);
            int stride = instanceFloats * 4, infoSize = instanceFloats - 21;
            int matrix = glGetAttribLocation(program, "instanceMatrix");
            for (int i = 0; i < 4; i++) Attribute(matrix + i, 4, stride, 16 * i, 1);
            int info = glGetAttribLocation(program, "aLandscapeInstance");
            int pigment = glGetAttribLocation(program, "aLandscapeCrownColor");
            int scrub = glGetAttribLocation(program, "testScrub");
            Attribute(info, infoSize, stride, 64, 1);
            Attribute(pigment, 4, stride, stride - 20, 1);
            Attribute(scrub, 1, stride, stride - 4, 1);
            glDrawArraysInstanced(4, 0, vertices, instances);
            for (int i = 0; i < 4; i++) glVertexAttribDivisor((uint)(matrix + i), 0);
            glVertexAttribDivisor((uint)info, 0);
            glVertexAttribDivisor((uint)pigment, 0);
            glVertexAttribDivisor((uint)scrub, 0);
        }

        static void Attribute(int at, int size, int stride, int offset, uint divisor)
        {
            if (at < 0) return;
            glEnableVertexAttribArray((uint)at);
            glVertexAttribPointer((uint)at, size, 0x1406, 0, stride, (IntPtr)offset);
            glVertexAttribDivisor((uint)at, divisor);
        }

        public void Dispose()
        {
            glDeleteBuffers(1, ref geometry);
            glDeleteBuffers(1, ref transforms);
        }
    }

    public static void RunCanopy(string angleDirectory, string sources)
    {
        System.Threading.Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture;
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, (programs, directory) => {
            const int width = 2560, height = 1440;
            uint framebuffer, depth;
            glGenFramebuffers(1, out framebuffer);
            glBindFramebuffer(0x8D40, framebuffer);
            Attach(FloatTexture(7, width, height, false, true));
            glGenRenderbuffers(1, out depth);
            glBindRenderbuffer(0x8D41, depth);
            glRenderbufferStorage(0x8D41, 0x81A6, width, height);
            glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depth);
            if (glCheckFramebufferStatus(0x8D40) != 0x8CD5) throw new InvalidOperationException("Incomplete canopy FBO");
            uint resolved = CanopyTarget(0, width / 2, height / 2, false);
            uint msaa = CanopyTarget(4, width / 2, height / 2, true);
            glBindFramebuffer(0x8D40, framebuffer);
            glEnable(0x0B71);
            glClearColor(0, 0, 0, 0);

            foreach (string pose in Directory.GetFiles(directory, "*.canopy")) {
                string name = Path.GetFileNameWithoutExtension(pose);
                using (var stream = new BinaryReader(File.OpenRead(pose))) {
                    var view = ReadDetailFloats(stream, 16);
                    var projection = ReadDetailFloats(stream, 16);
                    var sun = ReadDetailFloats(stream, 3);
                    float season = stream.ReadSingle();
                    var probes = new float[stream.ReadInt32()][];
                    for (int p = 0; p < probes.Length; p++) probes[p] = ReadDetailFloats(stream, 15);
                    var ground = new DetailTile[stream.ReadInt32()];
                    CanopyBatch[][] batches = null;
                    try {
                        for (int i = 0; i < ground.Length; i++) ground[i] = new DetailTile(stream);
                        batches = new CanopyBatch[stream.ReadInt32()][];
                        string[] variants = { "before", "after" };
                        for (int v = 0; v < batches.Length; v++) {
                            batches[v] = new CanopyBatch[stream.ReadInt32()];
                            for (int i = 0; i < batches[v].Length; i++) batches[v][i] = new CanopyBatch(stream);
                        }
                        uint terrain = programs["ground"];
                        int position = glGetAttribLocation(terrain, "position"), normal = glGetAttribLocation(terrain, "normal");
                        float[] probe = null;
                        int mode = 0;
                        bool terrainOnly = false;
                        Action<uint> configure = program => {
                            glUseProgram(program);
                            glUniformMatrix4fv(Uniform(program, "viewMatrix"), 1, 0, view);
                            glUniformMatrix4fv(Uniform(program, "projectionMatrix"), 1, 0, projection);
                            var direction = probe ?? sun;
                            glUniform3f(Uniform(program, "testSun"), direction[0], direction[1], direction[2]);
                            glUniform1i(Uniform(program, "testMode"), mode);
                            var sunDirection = probe != null;
                            glUniform3f(Uniform(program, "lsSunDirection"), sunDirection ? probe[3] : 0,
                                sunDirection ? probe[4] : 0, sunDirection ? probe[5] : 0);
                            if (probe != null) {
                                glUniform3f(Uniform(program, "testBeam"), probe[6], probe[7], probe[8]);
                                glUniform3f(Uniform(program, "testSky"), probe[9], probe[10], probe[11]);
                                glUniform3f(Uniform(program, "testBounce"), probe[12], probe[13], probe[14]);
                            }
                            glUniform1f(Uniform(program, "lsSeason"), season);
                        };
                        Action<int> draw = version => {
                            glClear(0x4100);
                            configure(terrain);
                            glUniform1i(Uniform(terrain, "lsMask"), 0);
                            glUniform1f(Uniform(terrain, "lsQuality"), 2);
                            foreach (var tile in ground) tile.Draw(terrain, position, normal, 0);
                            if (terrainOnly) return;
                            uint current = 0;
                            foreach (var batch in batches[version]) {
                                uint program = programs[batch.ScrubProgram ? "scrub" : variants[version]];
                                if (current != program) configure(program);
                                current = program;
                                batch.Draw(program);
                            }
                        };
                        glViewport(0, 0, width / 2, height / 2);
                        for (int v = 0; v < batches.Length; v++) {
                            draw(v);
                            SaveFloatPixels(Path.Combine(directory, name + "-" + v + ".rgba"), width / 2, height / 2);
                        }
                        for (int p = 0; p < probes.Length; p++) {
                            probe = probes[p];
                            for (mode = 1; mode <= 2; mode++)
                                for (int v = 0; v < batches.Length; v++) {
                                    draw(v);
                                    SaveFloatPixels(Path.Combine(directory, name + "-" + p + "-" + mode + "-" + v + ".rgba"),
                                        width / 2, p == 0 && mode == 1 ? height / 2 : height / 6);
                                }
                        }
                        if (probes.Length > 0) {
                            probe = probes[0];
                        }
                        if (name == "arrabida" || name == "arrabida-nadir") {
                            mode = 3;
                            terrainOnly = true;
                            draw(0);
                            SaveFloatPixels(Path.Combine(directory, name + "-vegetation.rgba"), width / 2, height / 2);
                            terrainOnly = false;
                            for (int v = 0; v < batches.Length; v++) {
                                draw(v);
                                SaveFloatPixels(Path.Combine(directory, name + "-models-" + v + ".rgba"), width / 2, height / 2);
                            }
                        }
                        if (name == "arrabida") {
                            mode = 4;
                            for (int v = 0; v < batches.Length; v++) {
                                glBindFramebuffer(0x8D40, msaa);
                                draw(v);
                                glBindFramebuffer(0x8CA8, msaa);
                                glBindFramebuffer(0x8CA9, resolved);
                                glBlitFramebuffer(0, 0, width / 2, height / 2, 0, 0, width / 2, height / 2, 0x4000, 0x2600);
                                glBindFramebuffer(0x8CA8, resolved);
                                SaveCanopyCrop(Path.Combine(directory, name + "-msaa-" + v + ".rgba8"), width / 2, height / 2);
                            }
                            glBindFramebuffer(0x8D40, framebuffer);
                        }
                        probe = null;
                        mode = 0;
                        if (!name.Contains("-lod-")) {
                            if (probes.Length > 0) { probe = probes[0]; mode = 1; }
                            glViewport(0, 0, width, height);
                            TimeDetail(name, _ => { }, draw);
                        }
                        CheckGl(name);
                    }
                    finally {
                        foreach (var tile in ground) if (tile != null) tile.Dispose();
                        if (batches != null) foreach (var group in batches) if (group != null)
                            foreach (var batch in group) if (batch != null) batch.Dispose();
                    }
                }
            }
        });
    }
}
