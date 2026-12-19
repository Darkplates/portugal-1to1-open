using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glBindVertexArray(uint array);
    [DllImport("libGLESv2")] static extern void glGenVertexArrays(int count, out uint array);
    [DllImport("libGLESv2")] static extern void glVertexAttribDivisor(uint index, uint divisor);
    [DllImport("libGLESv2")] static extern void glDrawArraysInstanced(uint mode, int first, int count, int instances);
    [DllImport("libGLESv2")] static extern void glDrawElementsInstanced(uint mode, int count, uint type, IntPtr indices, int instances);
    [DllImport("libGLESv2", EntryPoint = "glBufferData")]
    static extern void CrownIndexData(uint target, IntPtr size, byte[] data, uint usage);

    static float[] CrownFloats(string path)
    {
        var bytes = File.ReadAllBytes(path);
        var values = new float[bytes.Length / 4];
        Buffer.BlockCopy(bytes, 0, values, 0, bytes.Length);
        return values;
    }

    public static void RunCrowns(string angle, string sources)
    {
        RunWithProfile(angle, sources, false, 0, 0, false, 0, false, false, false, ProfileCrowns);
    }

    static Action CrownBatch(uint program, string geometry, float[] instances)
    {
        uint vao, data, transforms;
        glGenVertexArrays(1, out vao);
        glBindVertexArray(vao);
        var vertices = CrownFloats(geometry + ".vertices");
        glGenBuffers(1, out data);
        glBindBuffer(0x8892, data);
        glBufferData(0x8892, (IntPtr)(vertices.Length * 4), vertices, 0x88E4);
        string[] names = { "position", "normal", "color", "aCrownLight", "aTreeSurface", "aTreeSeasonPart", "aTreeWinterPart",
            "aCrownPositionDelta", "aCrownNormalDelta" };
        int[] sizes = { 3, 3, 3, 1, 1, 4, 4, 4, 4 };
        const int stride = 27;
        int offset = 0;
        for (int i = 0; i < names.Length; i++)
        {
            int attribute = glGetAttribLocation(program, names[i]);
            if (attribute >= 0)
            {
                glEnableVertexAttribArray((uint)attribute);
                glVertexAttribPointer((uint)attribute, sizes[i], 0x1406, 0, stride * 4, (IntPtr)(offset * 4));
            }
            offset += sizes[i];
        }
        glGenBuffers(1, out transforms);
        glBindBuffer(0x8892, transforms);
        glBufferData(0x8892, (IntPtr)(instances.Length * 4), instances, 0x88E4);
        uint matrix = (uint)glGetAttribLocation(program, "instanceMatrix");
        for (uint col = 0; col < 4; col++)
        {
            glEnableVertexAttribArray(matrix + col);
            glVertexAttribPointer(matrix + col, 4, 0x1406, 0, 64, (IntPtr)(col * 16));
            glVertexAttribDivisor(matrix + col, 1);
        }
        int count = vertices.Length / stride;
        var indexed = File.Exists(geometry + ".indices");
        if (indexed)
        {
            uint indices;
            var bytes = File.ReadAllBytes(geometry + ".indices");
            count = bytes.Length / 2;
            glGenBuffers(1, out indices);
            glBindBuffer(0x8893, indices);
            CrownIndexData(0x8893, (IntPtr)bytes.Length, bytes, 0x88E4);
        }
        return () =>
        {
            glUseProgram(program);
            glBindVertexArray(vao);
            if (indexed) glDrawElementsInstanced(4, count, 0x1403, IntPtr.Zero, instances.Length / 16);
            else glDrawArraysInstanced(4, 0, count, instances.Length / 16);
        };
    }

    static void ProfileCrowns(Dictionary<string, uint> programs, string sources)
    {
        const int width = 2560, height = 1440;
        uint framebuffer, color, depth;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenTextures(1, out color);
        glBindTexture(0x0DE1, color);
        glTexImage2D(0x0DE1, 0, 0x8058, width, height, 0, 0x1908, 0x1401, null);
        glFramebufferTexture2D(0x8D40, 0x8CE0, 0x0DE1, color, 0);
        glGenTextures(1, out depth);
        glBindTexture(0x0DE1, depth);
        glTexImage2D(0x0DE1, 0, 0x81A6, width, height, 0, 0x1902, 0x1405, null);
        glFramebufferTexture2D(0x8D40, 0x8D00, 0x0DE1, depth, 0);
        if (glCheckFramebufferStatus(0x8D40) != 0x8CD5) throw new InvalidOperationException("Crown framebuffer incomplete");
        glEnable(0x0B71);
        glEnable(0x0B44);
        glViewport(0, 0, width, height);
        glClearColor(0, 0, 0, 0);
        float focal = 1f / (float)Math.Tan(67 * Math.PI / 360);
        float[] projection = { focal * height / width, 0, 0, 0, 0, focal, 0, 0, 0, 0, -1.00002f, -1, 0, 0, -0.10f, 0 };
        bool budgetMissed = false;
        foreach (var scene in Directory.GetFiles(sources, "*.batches"))
        {
            string site = Path.GetFileNameWithoutExtension(scene);
            var view = CrownFloats(Path.Combine(sources, site + ".view"));
            var batches = new[] { new List<Action>(), new List<Action>() };
            foreach (string row in File.ReadAllLines(scene))
            {
                string[] fields = row.Split(' ');
                var instances = CrownFloats(Path.Combine(sources, fields[0] + ".instances"));
                for (int i = 0; i < batches.Length; i++)
                {
                    string version = i == 0 ? "before" : "after";
                    uint program = programs[version + (fields[2] == "1" ? "-seasonal" : "")];
                    glUseProgram(program);
                    glUniformMatrix4fv(glGetUniformLocation(program, "viewMatrix"), 1, 0, view);
                    glUniformMatrix4fv(glGetUniformLocation(program, "projectionMatrix"), 1, 0, projection);
                    glUniform1i(glGetUniformLocation(program, "isOrthographic"), 0);
                    glUniform1f(glGetUniformLocation(program, "uTreeSeason"), 0.47f);
                    glUniform3f(glGetUniformLocation(program, "uSun"), view[16], view[17], view[18]);
                    batches[i].Add(CrownBatch(program, Path.Combine(sources, version + "-" + fields[1]), instances));
                }
            }
            Action<int> draw = i =>
            {
                glClear(0x4100);
                foreach (var batch in batches[i]) batch();
            };
            var images = new byte[2][];
            for (int i = 0; i < images.Length; i++)
            {
                draw(i);
                images[i] = ReadCrownPixels(width, height);
            }
            CheckGl("Crown raster");
            var beforeP95 = new List<double>();
            var afterP95 = new List<double>();
            for (int round = 0; round < 5; round++)
            {
                double[] times = CrownTimes(draw, round % 2);
                beforeP95.Add(times[0]);
                afterP95.Add(times[1]);
            }
            beforeP95.Sort();
            afterP95.Sort();
            double[] p95 = { beforeP95[2], afterP95[2] };
            int union = 0, changed = 0, bottom = 0, top = 0;
            double oldBottom = 0, newBottom = 0, above = 0, delta = 0;
            var a = images[0]; var b = images[1];
            for (int i = 0; i < a.Length; i += 4)
            {
                if (a[i + 3] == 0 && b[i + 3] == 0) continue;
                union++;
                if ((a[i + 3] == 0) != (b[i + 3] == 0)) changed++;
                double oldLuma = CrownLuma(a, i), newLuma = CrownLuma(b, i);
                delta += Math.Abs(oldLuma - newLuma);
                if (IsCrownUnderside(a[i + 3]) && IsCrownUnderside(b[i + 3]))
                {
                    oldBottom += oldLuma; newBottom += newLuma; bottom++;
                }
                if (a[i + 3] == 255 && b[i + 3] == 255) { above += newLuma; top++; }
            }
            Console.WriteLine(string.Format(CultureInfo.InvariantCulture,
                "{0}: p95 {1:F4} -> {2:F4} ms ({3:+0.0000;-0.0000} ms); tree luma MAD {4:F2}, coverage change {5:P5}; " +
                "underside luma {6} -> {7} ({8} matched pixels); top {9:F1} ({10} pixels); frame luma MAD {11:F6}",
                site, p95[0], p95[1], p95[1] - p95[0], delta / Math.Max(1, union), (double)changed / Math.Max(1, union),
                bottom > 0 ? (oldBottom / bottom).ToString("F1", CultureInfo.InvariantCulture) : "n/a",
                bottom > 0 ? (newBottom / bottom).ToString("F1", CultureInfo.InvariantCulture) : "n/a",
                bottom, above / Math.Max(1, top), top, delta / (width * height)));
            if ((site == "rossio-eye" || site == "alfama-golden") && p95[1] > p95[0] + 0.15)
                budgetMissed = true;
            if ((site == "baixa-noon" || site == "belem-blue") &&
                (union == 0 || delta / (width * height) > 0.001 || (double)changed / union > 0.0001))
                throw new InvalidOperationException(site + ": control differs beyond raster precision");
        }
        WriteCrownMasks(programs, sources);
        if (budgetMissed) throw new InvalidOperationException("GPU crown timing budget missed");
    }

    static byte[] ReadCrownPixels(int width, int height)
    {
        var image = new byte[width * height * 4];
        var target = GCHandle.Alloc(image, GCHandleType.Pinned);
        try { glReadPixels(0, 0, width, height, 0x1908, 0x1401, target.AddrOfPinnedObject()); }
        finally { target.Free(); }
        return image;
    }

    static void WriteCrownMasks(Dictionary<string, uint> programs, string sources)
    {
        const int size = 512;
        glViewport(0, 0, size, size);
        foreach (var file in Directory.GetFiles(sources, "*.silhouette"))
        {
            var name = Path.GetFileNameWithoutExtension(file);
            var model = name.Split('_')[0];
            var pose = CrownFloats(file);
            var scale = pose[19];
            float[] projection = { scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, -.02f, 0, 0, 0, -1, 1 };
            float[] instance = { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, pose[16], pose[17], pose[18], 1 };
            foreach (var version in new[] { "before", "after" })
            {
                uint program = programs[version + (pose[20] == 1 ? "-seasonal" : "")];
                glUseProgram(program);
                glUniformMatrix4fv(glGetUniformLocation(program, "viewMatrix"), 1, 0, pose);
                glUniformMatrix4fv(glGetUniformLocation(program, "projectionMatrix"), 1, 0, projection);
                glUniform1i(glGetUniformLocation(program, "isOrthographic"), 1);
                glUniform1f(glGetUniformLocation(program, "uTreeSeason"), 0.47f);
                glClear(0x4100);
                CrownBatch(program, Path.Combine(sources, version + "-" + model), instance)();
                var image = ReadCrownPixels(size, size);
                var mask = new byte[size * size];
                for (int i = 0; i < mask.Length; i++) mask[i] = (byte)(image[4 * i + 3] > 64 ? 1 : 0);
                File.WriteAllBytes(Path.Combine(sources, version + "-" + name + ".mask"), mask);
            }
        }
        CheckGl("Crown silhouettes");
    }

    static double CrownLuma(byte[] pixels, int i)
    {
        return 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    }

    static bool IsCrownUnderside(byte alpha)
    {
        return alpha == 127 || alpha == 128;
    }

    static double[] CrownTimes(Action<int> draw, int start)
    {
        const int batches = 64, repetitions = 8;
        const uint elapsed = 0x88BF;
        var gen = Extension<GenQueries>("glGenQueriesEXT");
        var delete = Extension<DeleteQueries>("glDeleteQueriesEXT");
        var begin = Extension<BeginQuery>("glBeginQueryEXT");
        var end = Extension<EndQuery>("glEndQueryEXT");
        var result = Extension<QueryResult>("glGetQueryObjectui64vEXT");
        for (int i = 0; i < 16; i++) draw(i % 2);
        glFinish();
        int disjoint;
        glGetIntegerv(0x8FBB, out disjoint);
        var queries = new uint[batches];
        gen(batches, queries);
        for (int i = 0; i < batches; i++)
        {
            begin(elapsed, queries[i]);
            for (int j = 0; j < repetitions; j++) draw(((i ^ (i / 2)) & 1) ^ start);
            end(elapsed);
        }
        var samples = new[] { new List<double>(), new List<double>() };
        for (int i = 0; i < batches; i++)
        {
            ulong ns;
            result(queries[i], 0x8866, out ns);
            samples[((i ^ (i / 2)) & 1) ^ start].Add(ns / (1000000.0 * repetitions));
        }
        delete(batches, queries);
        glGetIntegerv(0x8FBB, out disjoint);
        CheckGl("Crown time query");
        if (disjoint != 0) throw new InvalidOperationException("Disjoint GPU clock");
        foreach (var sample in samples) sample.Sort();
        int p95 = (int)Math.Ceiling(0.95 * batches / 2) - 1;
        return new[] { samples[0][p95], samples[1][p95] };
    }
}
