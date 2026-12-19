using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glEnable(uint capability);
    [DllImport("libGLESv2")] static extern void glDisable(uint capability);

    static void CheckFlatPlane(string path, int width, int height, bool bytes, float reference)
    {
        int stride = bytes ? 4 : 16;
        var buffer = new byte[width * height * stride];
        var pinned = GCHandle.Alloc(buffer, GCHandleType.Pinned);
        try { glReadPixels(0, 0, width, height, 0x1908, bytes ? 0x1401u : 0x1406u, pinned.AddrOfPinnedObject()); }
        finally { pinned.Free(); }
        CheckGl("Flat plane readback");

        double peak = 0, rowStep = 0, previous = 0;
        for (int row = 0; row < height; row++)
        {
            double mean = 0;
            for (int x = 0; x < width; x++)
            {
                int offset = (row * width + x) * stride;
                double diff = (bytes ? buffer[offset] / 255.0 : BitConverter.ToSingle(buffer, offset)) - reference;
                mean += diff;
                peak = Math.Max(peak, Math.Abs(diff));
            }
            mean /= width;
            if (row > 0) rowStep = Math.Max(rowStep, Math.Abs(mean - previous));
            previous = mean;
        }
        File.WriteAllText(path, string.Format(CultureInfo.InvariantCulture, "{0} {1}", peak, rowStep));
    }

    static void ProfileOcclusion(Dictionary<string, uint> programs, string sources, bool baseline)
    {
        ProfileOcclusionPreset(programs, sources, baseline, 1152, 648, 460, 259, 8, "Medium");
        ProfileOcclusionPreset(programs, sources, baseline, 1280, 720, 640, 360, 12, "High");
    }

    static void ProfileOcclusionPreset(Dictionary<string, uint> programs, string sources, bool baseline,
        int width, int height, int sampleWidth, int sampleHeight, int samples, string preset)
    {
        var fixture = LookUniforms(Path.Combine(sources, "occlusion.txt"));
        string filePreset = preset == "High" ? "" : preset;
        fixture["uPixel"] = new[] { 1f / width, 1f / height };
        uint framebuffer, triangle, depth;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60), new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        uint scene = FloatTexture(0, width, height);
        uint resolved = FloatTexture(0, width, height);
        glGenTextures(1, out depth);
        glBindTexture(0x0DE1, depth);
        ConfigureTexture(0x0DE1, 0x812F);
        glTexParameteri(0x0DE1, 0x2800, 0x2600);
        glTexParameteri(0x0DE1, 0x2801, 0x2600);
        glTexImage2D(0x0DE1, 0, 0x81A6, width, height, 0, 0x1902, 0x1405, null); // DEPTH_COMPONENT24
        uint ao = Texture2D(0, sampleWidth, sampleHeight, null);
        uint filtered = Texture2D(0, sampleWidth, sampleHeight, null);
        uint sceneProgram = programs["occlusionScene"];
        int flatCount = fixture["uPitches"].Length * fixture["uHeights"].Length;
        for (int index = 0; index <= flatCount + 1; index++)
        {
            bool wallProbe = index == flatCount + 1;
            bool obstacles = index >= flatCount;
            float pitch = wallProbe ? -0.11f : obstacles ? -0.5f : fixture["uPitches"][index % fixture["uPitches"].Length];
            float altitude = wallProbe ? 2.8f : obstacles ? 4.2f : fixture["uHeights"][index / fixture["uPitches"].Length];
            FullscreenProgram(sceneProgram);
            foreach (var item in fixture)
                if (item.Key == "uProjection" || item.Key == "uInverseProjection") SetFloats(sceneProgram, item.Key, item.Value);
            glUniform1f(Uniform(sceneProgram, "uPitch"), pitch);
            glUniform1f(Uniform(sceneProgram, "uHeight"), altitude);
            glUniform1i(Uniform(sceneProgram, "uObstacles"), obstacles ? 1 : 0);
            glUniform1i(Uniform(sceneProgram, "uWallProbe"), wallProbe ? 1 : 0);
            glFramebufferTexture2D(0x8D40, 0x8D00, 0x0DE1, depth, 0);
            Attach(scene);
            glClearColor(0.375f, 0.375f, 0.375f, 1);
            glClear(0x4000 | 0x0100);
            glEnable(0x0B71);
            LookDraw(width, height);
            glDisable(0x0B71);
            glFramebufferTexture2D(0x8D40, 0x8D00, 0x0DE1, 0, 0);

            foreach (string suffix in baseline ? new[] { "Before", "" } : new[] { "" })
            {
                uint program = programs["occlusion" + suffix];
                FullscreenProgram(program);
                foreach (var item in fixture)
                    if (item.Key != "uPitches" && item.Key != "uHeights") SetFloats(program, item.Key, item.Value);
                LookTexture(program, "tDepth", 0, depth);
                glUniform1i(Uniform(program, "uSamples"), samples);
                Attach(ao);
                LookDraw(sampleWidth, sampleHeight);
                if (obstacles && !wallProbe) TimeHorizonDraws("SSAO " + preset + suffix, sampleWidth, sampleHeight);
                else if (!wallProbe) CheckFlatPlane(Path.Combine(sources, "occlusion" + filePreset + suffix + "-" + index + ".txt"),
                    sampleWidth, sampleHeight, true, 0);

                uint aoInput = ao;
                if (programs.TryGetValue("blurOcclusion" + suffix, out program))
                {
                    FullscreenProgram(program);
                    foreach (var name in new[] { "uPixel", "uInverseProjection", "uNearFar" }) SetFloats(program, name, fixture[name]);
                    LookTexture(program, "tDepth", 0, depth);
                    LookTexture(program, "tAO", 2, ao);
                    Attach(filtered);
                    LookDraw(sampleWidth, sampleHeight);
                    if (obstacles && !wallProbe) TimeHorizonDraws("Occlusion filter " + preset + suffix, sampleWidth, sampleHeight);
                    aoInput = filtered;
                }
                program = programs["applyOcclusion" + suffix];
                FullscreenProgram(program);
                foreach (var name in new[] { "uPixel", "uInverseProjection", "uNearFar" }) SetFloats(program, name, fixture[name]);
                LookTexture(program, "tDepth", 0, depth);
                LookTexture(program, "tColor", 1, scene);
                LookTexture(program, "tAO", 2, aoInput);
                Attach(resolved);
                LookDraw(width, height);
                string path = Path.Combine(sources, "resolve" + filePreset + suffix + "-" + index);
                if (wallProbe)
                {
                    SaveFloatPixels(Path.Combine(sources, "occlusionWall" + filePreset + suffix + ".bin"), width, height);
                }
                else if (obstacles)
                {
                    TimeHorizonDraws("Occlusion resolve " + preset + suffix, width, height);
                    SaveFloatPixels(path + ".bin", width, height);
                }
                else CheckFlatPlane(path + ".txt", width, height, false, 0.375f);
            }
        }
        CheckGl("Occlusion probe");
    }
}
