using System;
using System.Collections.Generic;
using System.IO;

public static partial class SkyAngleSmoke
{
    public static void RunSnow(string angleDirectory, string sources, float clearLine, float clearDepth,
        float stormLine, float stormDepth, float[] pose)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false,
            (programs, directory) => ProfileSnow(programs, directory, clearLine, clearDepth, stormLine, stormDepth, pose));
    }

    static void ProfileSnow(Dictionary<string, uint> programs, string sources, float clearLine, float clearDepth,
        float stormLine, float stormDepth, float[] pose)
    {
        const int width = 1280, height = 720;
        uint triangle, framebuffer;
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60),
            new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        uint output = FloatTexture(7, width, height, false, true);
        Texture2D(1, 2, 2, new byte[] { 207,185,159,255, 66,128,73,255, 50,57,51,255, 95,91,117,255 });
        Texture2D(5, 1, 1, new byte[] { 64,0,0,255 });
        Attach(output);
        glViewport(0, 0, width, height);

        string[] labels = { "summer", "lowland", "winter", "storm" };
        float[] elevations = { 1860, 580, 1860, 1860 };
        float[] lines = { 3000, 1586, 1586, 1323 };
        float[] depths = { 0, 0.254f, 0.254f, 0.609f };
        Action<uint, int> select = (program, scenario) =>
        {
            FullscreenProgram(program);
            glUniform1i(Uniform(program, "map"), 1);
            glUniform1i(Uniform(program, "oCoastPages"), 3);
            glUniform1i(Uniform(program, "oCoastShore"), 4);
            glUniform1i(Uniform(program, "lsMask"), 5);
            glUniform1i(Uniform(program, "lsCliffCover"), 5);
            glUniform1i(Uniform(program, "lsGraniteCover"), 5);
            glUniform4f(Uniform(program, "lsTile"), 44000, 72500, 512, 0);
            glUniform1f(Uniform(program, "lsQuality"), 2);
            glUniform1f(Uniform(program, "lsSnowActive"), scenario == 0 ? 0 : 1);
            glUniform2f(Uniform(program, "lsSnowOrigin"), 44000, -72500);
            glUniform1f(Uniform(program, "lsSnowZone"), 1);
            glUniform3f(Uniform(program, "lsSnowPlain"), lines[scenario], depths[scenario], lines[scenario]);
            glUniform1f(Uniform(program, "testAltitude"), elevations[scenario]);
            glUniform1f(Uniform(program, "testLight"), scenario == 3 ? 0.25f : 1);
            glUniform1i(Uniform(program, "testSurface"), 0);
            var identity = new float[] { 1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1 };
            glUniformMatrix4fv(Uniform(program, "modelMatrix"), 1, 0, identity);
            glUniformMatrix4fv(Uniform(program, "viewMatrix"), 1, 0, identity);
        };
        var paired = new[] { programs["baseline"], programs["snow"] };
        for (int scenario = 0; scenario < labels.Length; scenario++)
        {
            for (int candidate = 0; candidate < 2; candidate++)
            {
                select(paired[candidate], scenario);
                glDrawArrays(4, 0, 3);
                SaveFloatPixels(Path.Combine(sources, labels[scenario] + "-" + candidate + ".bin"), width, height);
                CheckGl("Snow readback " + labels[scenario]);
            }
            int current = scenario;
            TimePairedSnow(labels[scenario], side => select(paired[side], current), () => glDrawArrays(4, 0, 3));
        }

        string[] torre = { "sun", "shade", "storm", "granite", "moved", "matte" };
        uint snow = programs["snow"];
        select(snow, 2);
        glUniform2f(Uniform(snow, "lsSnowOrigin"), pose[3], -pose[4]);
        glUniform3f(Uniform(snow, "lsSnowSun"), pose[0], pose[1], pose[2]);
        glUniform1f(Uniform(snow, "testAltitude"), pose[5] - pose[6]);
        int cropWidth = (int)pose[10], cropHeight = (int)pose[11];
        glViewport(0, 0, cropWidth, cropHeight);
        for (int i = 0; i < torre.Length; i++)
        {
            bool moved = i == 4;
            bool overcast = i == 2 || i == 3;
            glUniform3f(Uniform(snow, "cameraPosition"), moved ? pose[7] : 0, pose[5], moved ? pose[9] : 0);
            glUniform1i(Uniform(snow, "testSurface"), moved ? 1 : i + 1);
            glUniform1f(Uniform(snow, "lsSnowActive"), i == 3 ? 0 : 1);
            glUniform3f(Uniform(snow, "lsSnowPlain"), overcast ? stormLine : clearLine, overcast ? stormDepth : clearDepth, 0);
            glDrawArrays(4, 0, 3);
            SaveFloatPixels(Path.Combine(sources, "torre-" + torre[i] + ".bin"), cropWidth, cropHeight);
            CheckGl("Torre snow readback " + torre[i]);
        }
    }

    static void TimePairedSnow(string label, Action<int> select, Action draw)
    {
        const int samples = 32, batch = 12;
        var totals = new[] { new double[samples], new double[samples] };
        var ratios = new double[samples];
        for (int step = -6; step < samples; step++)
        {
            int first = step & 1;
            for (int order = 0; order < 2; order++)
            {
                int side = first ^ order;
                select(side);
                glFinish();
                var watch = System.Diagnostics.Stopwatch.StartNew();
                for (int i = 0; i < batch; i++) draw();
                glFinish();
                if (step >= 0) totals[side][step] = watch.Elapsed.TotalMilliseconds / batch;
            }
            if (step >= 0) ratios[step] = totals[1][step] / totals[0][step];
        }
        foreach (var values in totals) Array.Sort(values);
        Array.Sort(ratios);
        Console.WriteLine("{0}: paired synchronized draw ms p50/p95 {1:F3}/{2:F3} → {3:F3}/{4:F3}, median ratio {5:F3}",
            label, Median(totals[0]), totals[0][30], Median(totals[1]), totals[1][30], Median(ratios));
    }

    static double Median(double[] values)
    {
        int centre = values.Length / 2;
        return (values[centre - 1] + values[centre]) * 0.5;
    }
}
