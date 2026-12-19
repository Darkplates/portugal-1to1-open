using System;
using System.Collections.Generic;
using System.IO;

public static partial class SkyAngleSmoke
{
    public static void TimeFurniture(string dll, string folder)
    {
        RunWithProfile(dll, folder, false, 0, 0, false, 0, false, false, false, FurnitureReplay);
    }

    static Action FurnitureBatch(BinaryReader input)
    {
        int vertices = input.ReadInt32(), instances = input.ReadInt32();
        var data = new float[vertices * 3 + instances * 16];
        for (int i = 0; i < data.Length; i++) data[i] = input.ReadSingle();
        uint buffer;
        glGenBuffers(1, out buffer);
        glBindBuffer(0x8892, buffer);
        glBufferData(0x8892, new IntPtr(data.Length * 4), data, 0x88E4);
        return () => {
            glBindBuffer(0x8892, buffer);
            glVertexAttribPointer(0, 3, 0x1406, 0, 0, IntPtr.Zero);
            for (uint col = 0; col < 4; col++)
                glVertexAttribPointer(1 + col, 4, 0x1406, 0, 64, new IntPtr(vertices * 12 + col * 16));
            glDrawArraysInstanced(4, 0, vertices, instances);
        };
    }

    static void FurnitureReplay(Dictionary<string,uint> programs, string folder)
    {
        uint framebuffer, color, program = programs["furniture"];
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenTextures(1, out color);
        glBindTexture(0x0DE1, color);
        glTexImage2D(0x0DE1, 0, 0x8058, 2560, 1440, 0, 0x1908, 0x1401, null);
        glFramebufferTexture2D(0x8D40, 0x8CE0, 0x0DE1, color, 0);
        if (glCheckFramebufferStatus(0x8D40) != 0x8CD5) throw new InvalidOperationException("Incomplete framebuffer");
        glViewport(0, 0, 2560, 1440);
        glUseProgram(program);
        glEnable(0x0B44);
        for (uint i = 0; i < 5; i++) {
            glEnableVertexAttribArray(i);
            glVertexAttribDivisor(i, i == 0 ? 0u : 1u);
        }
        foreach (var path in Directory.GetFiles(folder, "*.bin"))
        using (var input = new BinaryReader(File.OpenRead(path))) {
            glUniform4f(Uniform(program, "aim"), input.ReadSingle(), input.ReadSingle(), input.ReadSingle(), input.ReadSingle());
            var passes = new[] { new List<Action>(), new List<Action>() };
            foreach (var pass in passes) {
                int count = input.ReadInt32();
                for (int j = 0; j < count; j++) pass.Add(FurnitureBatch(input));
            }
            Action<int> drawPhase = phase => {
                glClear(0x4000);
                foreach (var draw in passes[phase]) draw();
            };
            // Preserve every sample. With 64 queries, just four context
            // switches can dominate the tail on a shared workstation.
            int rounds = File.Exists(Path.Combine(folder, "long-run")) ? 64 :
                File.Exists(Path.Combine(folder, "extended")) ? 8 : 1;
            var times = new[] { new List<double>(), new List<double>() };
            for (int i = 0; i < rounds; i++) {
                var part = FoliageTimes(drawPhase);
                for (int j = 0; j < 2; j++) times[j].AddRange(part[j]);
            }
            foreach (var series in times) series.Sort();
            int n = times[0].Count, mid = n/2 - 1, tail = (int)Math.Ceiling(.95*n) - 1;
            Console.WriteLine("{0} GPU p50 {1:F4}/{2:F4} p95 {3:F4}/{4:F4} delta {5:F4} n={6}",
                Path.GetFileName(path), times[0][mid], times[1][mid], times[0][tail], times[1][tail],
                times[1][tail] - times[0][tail], n);
        }
    }
}
