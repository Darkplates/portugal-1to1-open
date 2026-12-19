using System;
using System.Collections.Generic;
using System.IO;
using System.Globalization;

public static partial class SkyAngleSmoke
{
    public static void RunCrownFoliage(string angle, string sources)
    {
        RunWithProfile(angle, sources, false, 0, 0, false, 0, false, false, false, ProfileCrownFoliage);
    }

    static Action CrownLeafBatch(uint program, string geometry, float[] instances)
    {
        Action draw = CrownBatch(program, geometry, instances);
        string path = geometry + ".leaf";
        int location = glGetAttribLocation(program, "aCrownLeaf");
        if (location >= 0 && File.Exists(path))
        {
            uint buffer;
            float[] values = CrownFloats(path);
            glGenBuffers(1, out buffer);
            glBindBuffer(0x8892, buffer);
            glBufferData(0x8892, (IntPtr)(values.Length * 4), values, 0x88E4);
            glEnableVertexAttribArray((uint)location);
            glVertexAttribPointer((uint)location, 4, 0x1406, 0, 16, IntPtr.Zero);
        }
        return draw;
    }

    static void ProfileCrownFoliage(Dictionary<string, uint> programs, string sources)
    {
        const int width = 2560, height = 1440;
        uint framebuffer;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glFramebufferTexture2D(0x8D40, 0x8CE0, 0x0DE1, Texture2D(0, width, height, null), 0);
        uint depth;
        glGenTextures(1, out depth);
        glBindTexture(0x0DE1, depth);
        glTexImage2D(0x0DE1, 0, 0x81A6, width, height, 0, 0x1902, 0x1405, null);
        glFramebufferTexture2D(0x8D40, 0x8D00, 0x0DE1, depth, 0);
        Check(glCheckFramebufferStatus(0x8D40) == 0x8CD5, "Crown foliage framebuffer");
        int atlasSize = int.Parse(File.ReadAllText(Path.Combine(sources, "leaf-atlas.size")), CultureInfo.InvariantCulture);
        Texture2D(1, atlasSize, atlasSize, File.ReadAllBytes(Path.Combine(sources, "leaf-atlas.rgba")));
        glTexParameteri(0x0DE1, 0x2801, 0x2703);
        glGenerateMipmap(0x0DE1);
        string woodlandPath = Path.Combine(sources, "woodland-atlas.rgba");
        if (File.Exists(woodlandPath)) {
            int woodlandSize = int.Parse(File.ReadAllText(Path.Combine(sources, "woodland-atlas.size")), CultureInfo.InvariantCulture);
            Texture2D(2, woodlandSize, woodlandSize, File.ReadAllBytes(woodlandPath));
            glTexParameteri(0x0DE1, 0x2801, 0x2703);
            glGenerateMipmap(0x0DE1);
        }
        glEnable(0x0B71);
        glEnable(0x0B44);
        glViewport(0, 0, width, height);
        glClearColor(0, 0, 0, 0);
        float focal = 1f / (float)Math.Tan(67 * Math.PI / 360);
        float[] projection = { focal * height / width, 0, 0, 0, 0, focal, 0, 0, 0, 0, -1.00002f, -1, 0, 0, -0.10f, 0 };
        bool passed = true;
        foreach (var scene in Directory.GetFiles(sources, "*.batches"))
        {
            string site = Path.GetFileNameWithoutExtension(scene);
            float[] view = CrownFloats(Path.Combine(sources, site + ".view"));
            var batches = new[] { new List<Action>(), new List<Action>() };
            foreach (string row in File.ReadAllLines(scene))
            {
                if (row.Length == 0) continue;
                string[] fields = row.Split(' ');
                var instances = CrownFloats(Path.Combine(sources, fields[0] + ".instances"));
                for (int i = 0; i < batches.Length; i++)
                {
                    string version = i == 0 ? "before" : "after";
                    bool wood = i == 1 && fields[2] == "2";
                    uint program = programs[version + (fields[2] == "1" ? "-seasonal" : "")];
                    glUseProgram(program);
                    glUniformMatrix4fv(glGetUniformLocation(program, "viewMatrix"), 1, 0, view);
                    glUniformMatrix4fv(glGetUniformLocation(program, "projectionMatrix"), 1, 0, projection);
                    glUniform1f(glGetUniformLocation(program, "uTreeSeason"), 0.47f);
                    glUniform1f(glGetUniformLocation(program, "uPropCrownTime"), 3f);
                    int atlas = glGetUniformLocation(program, "tPropLeafClusters");
                    glUniform3f(glGetUniformLocation(program, "uSun"), view[16], view[17], view[18]);
                    var batch = CrownLeafBatch(program, Path.Combine(sources, version + "-" + fields[1]), instances);
                    batches[i].Add(() => {
                        glUseProgram(program);
                        glUniform1i(atlas, wood ? 2 : 1);
                        batch();
                    });
                }
            }
            Action<int> draw = i =>
            {
                glClear(0x4100);
                foreach (var batch in batches[i]) batch();
            };
            draw(0);
            byte[] baseline = ReadCrownPixels(width, height);
            draw(1);
            byte[] candidate = ReadCrownPixels(width, height);
            CheckGl("Crown foliage raster");

            int changes = 0, visibleChanges = 0, interior = 0, gaps = 0, lost = 0, gained = 0;
            double lumaChange = 0;
            for (int y = 0; y < height; y++) for (int x = 0; x < width; x++)
            {
                int i = 4 * (y * width + x);
                if (baseline[i + 3] == 0 && candidate[i + 3] != 0) gained++;
                if (candidate[i + 3] == 0 && baseline[i + 3] != 0) lost++;
                int red = Math.Abs(baseline[i] - candidate[i]);
                int green = Math.Abs(baseline[i + 1] - candidate[i + 1]);
                int blue = Math.Abs(baseline[i + 2] - candidate[i + 2]);
                int difference = Math.Max(red, Math.Max(green, blue));
                if (difference > 0) changes++;
                if (difference > 12) visibleChanges++;
                lumaChange += Math.Abs(CrownLuma(baseline, i) - CrownLuma(candidate, i));
                if (x < 4 || x + 4 >= width || y < 4 || y + 4 >= height || baseline[i + 3] < 64 ||
                    baseline[i - 16 + 3] < 64 || baseline[i + 16 + 3] < 64 ||
                    baseline[i - 16 * width + 3] < 64 || baseline[i + 16 * width + 3] < 64) continue;
                interior++;
                if (candidate[i + 3] == 0) gaps++;
            }
            int pixels = width * height;
            Console.WriteLine(string.Format(CultureInfo.InvariantCulture,
                "{0}: any RGB change {1:P3}; >12 RGB change {2:P3}; luma MAD {3:F3}; " +
                "silhouette gain {4}, loss {5} pixels; new interior gaps {6} / {7}",
                site, (double)changes / pixels, (double)visibleChanges / pixels, lumaChange / pixels,
                gained, lost, gaps, interior));
            bool woodland = File.Exists(Path.Combine(sources, "woodland-run"));
            if ((site.StartsWith("lm-") || site.StartsWith("i-")) && changes > 0.02 * pixels) passed = false;
            if ((site == "s-viseu-se" || site == "s-vila-real" || site == "tomar-jardim-eye") && gaps == 0)
                passed = false;
            if (site == "s-braga-se")
            {
                if (File.Exists(Path.Combine(sources, "braga-png")))
                {
                    File.WriteAllBytes(Path.Combine(sources, site + "-before.rgba"), baseline);
                    File.WriteAllBytes(Path.Combine(sources, site + "-after.rgba"), candidate);
                }
                if (!woodland && (gaps == 0 || gained < 5000)) passed = false;
            }
            bool forestEye = site.EndsWith("-stand");
            if (forestEye && (gaps == 0 || changes < 1000)) passed = false;
            if (site == "s-braga-se" || site == "rossio-eye" || forestEye)
            {
                double[][] times = FoliageTimes(draw);
                Console.WriteLine(string.Format(CultureInfo.InvariantCulture,
                    "{0}: GPU p50 {1:F4} -> {2:F4} ms; p95 {3:F4} -> {4:F4} ms",
                    site, times[0][31], times[1][31], times[0][60], times[1][60]));
                if (times[1][31] - times[0][31] > (forestEye ? 0.40 : 0.30)) passed = false;
            }
        }
        Check(passed, "Crown foliage acceptance (Braga time and gaps, aerial pixels)");
    }

    static double[][] FoliageTimes(Action<int> draw)
    {
        const int count = 128, repetitions = 4;
        const uint elapsed = 0x88BF;
        var generate = Extension<GenQueries>("glGenQueriesEXT");
        var delete = Extension<DeleteQueries>("glDeleteQueriesEXT");
        var begin = Extension<BeginQuery>("glBeginQueryEXT");
        var end = Extension<EndQuery>("glEndQueryEXT");
        var read = Extension<QueryResult>("glGetQueryObjectui64vEXT");
        for (int i = 0; i < 16; i++) draw(i % 2);
        glFinish();
        int disjoint;
        glGetIntegerv(0x8FBB, out disjoint);
        var ids = new uint[count];
        var samples = new[] { new double[count / 2], new double[count / 2] };
        generate(count, ids);
        try
        {
            for (int i = 0; i < count; i++)
            {
                int version = (i ^ (i / 2)) & 1;
                begin(elapsed, ids[i]);
                for (int r = 0; r < repetitions; r++) draw(version);
                end(elapsed);
            }
            var index = new[] { 0, 0 };
            for (int i = 0; i < count; i++)
            {
                int version = (i ^ (i / 2)) & 1;
                ulong ns;
                read(ids[i], 0x8866, out ns);
                samples[version][index[version]++] = ns / (1e6 * repetitions);
            }
            glGetIntegerv(0x8FBB, out disjoint);
        }
        finally { delete(count, ids); }
        CheckGl("Crown foliage GPU timing");
        Check(disjoint == 0, "Crown foliage disjoint GPU timer");
        foreach (var sample in samples) Array.Sort(sample);
        return samples;
    }
}
