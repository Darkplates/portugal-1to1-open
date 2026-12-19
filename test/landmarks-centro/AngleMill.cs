using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glGenRenderbuffers(int n, out uint id);
    [DllImport("libGLESv2")] static extern void glBindRenderbuffer(uint target, uint id);
    [DllImport("libGLESv2")] static extern void glRenderbufferStorage(uint target, uint format, int width, int height);
    [DllImport("libGLESv2")] static extern void glFramebufferRenderbuffer(uint target, uint attachment, uint type, uint id);

    static Action MillDraw(string file, uint program)
    {
        var draws = new List<int>();
        var vertices = new List<float>();
        using (var input = new BinaryReader(File.OpenRead(file)))
        {
            while (input.BaseStream.Position < input.BaseStream.Length)
            {
                int count = (int)input.ReadSingle();
                draws.Add(count);
                for (int i = 0; i < count * 5; i++) vertices.Add(input.ReadSingle());
            }
        }
        Console.WriteLine("{0}: {1} triangles / {2} draws", Path.GetFileName(file), vertices.Count/15, draws.Count);
        uint buffer;
        glGenBuffers(1, out buffer);
        glBindBuffer(0x8892, buffer);
        glBufferData(0x8892, new IntPtr(vertices.Count*4), vertices.ToArray(), 0x88E4);
        return () => {
            glClear(0x4100);
            glBindBuffer(0x8892, buffer);
            FullscreenProgram(program);
            int start = 0;
            foreach (int count in draws) { glDrawArrays(4, start, count); start += count; }
        };
    }

    static void MeasureMill(Dictionary<string,uint> programs, string directory)
    {
        uint framebuffer, depth;
        var target = Texture2D(0, 1920, 1080, null);
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        Attach(target);
        glGenRenderbuffers(1, out depth);
        glBindRenderbuffer(0x8D41, depth);
        glRenderbufferStorage(0x8D41, 0x81A6, 1920, 1080);
        glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depth);
        glEnable(0x0B71);
        glViewport(0,0,1920,1080);
        var draws = new[] { MillDraw(Path.Combine(directory,"before.bin"), programs["mill"]),
                            MillDraw(Path.Combine(directory,"after.bin"), programs["mill"]) };
        var times = new[] { new List<double>(), new List<double>(), new List<double>() };
        var watch = new Stopwatch();
        const int batch = 16;
        for (int i = -10; i < 100; i++)
        {
            for (int j = 0; j < 2; j++)
            {
                int variant = (i+j)&1;
                glFinish();
                watch.Restart();
                for (int k = 0; k < batch; k++) draws[variant]();
                glFinish();
                watch.Stop();
                CheckGl("Mill draw");
                if (i >= 0) times[variant].Add(watch.Elapsed.TotalMilliseconds/batch);
            }
            if (i >= 0) times[2].Add(times[1][i]-times[0][i]);
        }
        foreach (var t in times)
        {
            t.Sort();
            Console.WriteLine("p50 {0:F5} ms, p95 {1:F5} ms", t[49], t[94]);
        }
        if (times[2][94] > 0.2) throw new Exception("Mill geometry exceeds the paired budget.");
    }

    public static void RunMill(string directory, string sources)
    {
        RunWithProfile(directory, sources, false, 0, 0, false, 0, false, false, false, MeasureMill);
    }
}
