using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    public static void TimeFields(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, TimeFieldPass);
    }

    static void TimeFieldPass(Dictionary<string, uint> programs, string sources)
    {
        const int width = 2560, height = 1440;
        uint framebuffer, color, buffer;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenTextures(1, out color);
        glBindTexture(0x0DE1, color);
        glTexImage2D(0x0DE1, 0, 0x8058, width, height, 0, 0x1908, 0x1401, null);
        glFramebufferTexture2D(0x8D40, 0x8CE0, 0x0DE1, color, 0);
        if (glCheckFramebufferStatus(0x8D40) != 0x8CD5) throw new InvalidOperationException("Field palette framebuffer incomplete");

        byte[] source = File.ReadAllBytes(Path.Combine(sources, "mesh.bin"));
        var vertices = new float[source.Length / sizeof(float)];
        Buffer.BlockCopy(source, 0, vertices, 0, source.Length);
        glGenBuffers(1, out buffer);
        glBindBuffer(0x8892, buffer);
        glBufferData(0x8892, new IntPtr(source.Length), vertices, 0x88E4);
        glViewport(0, 0, width, height);
        glEnable(0x0B44);
        glClearColor(0, 0, 0, 0);
        foreach (var name in new[] { "is-furnas-village", "is-pico-vineyards" })
        {
            var passes = new List<Action>();
            foreach (var label in new[] { "before", "after" })
                passes.Add(MakePass(programs, label, buffer, vertices.Length / 3, Path.Combine(sources, label), name));
            var samples = new[] { new List<double>(), new List<double>() };
            for (int frame = -15; frame < 100; frame++)
            for (int step = 0; step < 2; step++)
            {
                int index = (frame + step) & 1;
                var timer = System.Diagnostics.Stopwatch.StartNew();
                passes[index]();
                glFinish();
                if (frame >= 0) samples[index].Add(timer.Elapsed.TotalMilliseconds);
            }
            foreach (var set in samples) set.Sort();
            Console.WriteLine("{0} p50 {1:F3}/{2:F3} p95 {3:F3}/{4:F3} ms", name,
                samples[0][49], samples[1][49], samples[0][94], samples[1][94]);
        }
    }

    static Action MakePass(Dictionary<string, uint> programs, string label, uint strip, int count, string prefix, string name)
    {
        uint program = programs[label];
        string path = prefix + name + ".bin";
        uint position = (uint)glGetAttribLocation(program, "position");
        glEnableVertexAttribArray(position);

        glUseProgram(program);
        glUniformMatrix4fv(Uniform(program, "modelMatrix"), 1, 0,
            new float[] { 1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1 });
        glUniform1f(Uniform(program, "uHydrangeaBloom"), 1);
        int matrix = Uniform(program, "instanceMatrix");
        byte[] data = File.ReadAllBytes(path);
        var input = new float[data.Length / 4];
        Buffer.BlockCopy(data, 0, input, 0, data.Length);
        glUniform3f(Uniform(program, "cameraPosition"), input[0], input[1], input[2]);
        glUniform4f(Uniform(program, "aim"), input[3], input[4], input[5], input[6]);
        var row = new float[16];
        var plots = new List<Action>();
        if (name == "is-pico-vineyards")
        {
            uint mask = Texture2D(0, 128, 128, File.ReadAllBytes(prefix + "mask.bin"));
            ConfigureTexture(0x0DE1, 0x812F);
            foreach (string kind in new[] { "ground", "wall", "vine" })
            {
                uint material = programs[kind];
                glUseProgram(material);
                glUniform3f(Uniform(material, "cameraPosition"), input[0], input[1], input[2]);
                glUniform4f(Uniform(material, "aim"), input[3], input[4], input[5], input[6]);
                if (kind == "ground") glUniform1f(Uniform(material, "uPicoSize"), 512);
                if (kind == "vine") glUniform1f(Uniform(material, "uPicoLeafCover"), 1);
                byte[] raw = File.ReadAllBytes(prefix + kind + ".bin");
                var values = new float[raw.Length / 4];
                Buffer.BlockCopy(raw, 0, values, 0, raw.Length);
                uint vbo;
                glGenBuffers(1, out vbo);
                glBindBuffer(0x8892, vbo);
                glBufferData(0x8892, new IntPtr(raw.Length), values, 0x88E4);
                plots.Add(() => {
                    glUseProgram(material);
                    glBindTexture(0x0DE1, mask);
                    glBindBuffer(0x8892, vbo);
                    glEnableVertexAttribArray(0);
                    glEnableVertexAttribArray(1);
                    glVertexAttribPointer(0, 3, 0x1406, 0, 20, IntPtr.Zero);
                    glVertexAttribPointer(1, 2, 0x1406, 0, 20, new IntPtr(12));
                    glDrawArrays(4, 0, values.Length / 5);
                });
            }
        }
        return () => {
            glUseProgram(program);
            glBindBuffer(0x8892, strip);
            glVertexAttribPointer(position, 3, 0x1406, 0, 0, IntPtr.Zero);
            glClear(0x4000);
            for (int j = 7; j < input.Length; j += 16)
            {
                Array.Copy(input, j, row, 0, 16);
                glUniformMatrix4fv(matrix, 1, 0, row);
                glDrawArrays(4, 0, count);
            }
            foreach (var draw in plots) draw();
        };
    }
}
