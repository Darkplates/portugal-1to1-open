using System;
using System.Collections.Generic;
using System.IO;

public static partial class SkyAngleSmoke
{
    public static void RunWetGround(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, ProfileWetGround);
    }

    static void ProfileWetGround(Dictionary<string, uint> programs, string sources)
    {
        const int width = 128, height = 64;
        uint triangle, framebuffer;
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60),
            new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        Attach(FloatTexture(7, width, height, false, true));
        glViewport(0, 0, width, height);
        string[] names = { "dry", "draining", "front", "slope", "lamp", "plaza", "dry-pool", "dry-day-pool",
            "mirror-dry", "mirror-day", "mirror-draining", "mirror-wet", "mirror-window", "mirror-shop" };
        float[] wetness = { 0, 0.16f, 0.72f, 0.72f, 0.72f, 0.72f, 0, 0, 0, 0.72f, 0.16f, 0.72f, 0.72f, 0.72f };
        foreach (var item in programs)
        {
            if (item.Key == "rossio-paving") continue;
            uint program = item.Value;
            FullscreenProgram(program);
            glUniform1i(Uniform(program, "oCoastPages"), 3);
            glUniform1i(Uniform(program, "oCoastShore"), 4);
            glUniformMatrix4fv(Uniform(program, "viewMatrix"), 1, 0,
                new float[] { 1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1 });
            glUniform3f(Uniform(program, "uGroundWetSky"), 0.16f, 0.20f, 0.29f);
            for (int i = 0; i < names.Length; i++)
            {
                glUniform1f(Uniform(program, "uGroundWetness"), wetness[i]);
                glUniform1f(Uniform(program, "probeUp"), i == 3 ? 0.970f : 1);
                glUniform1f(Uniform(program, "uStreetPoolNight"), i >= 4 && i <= 6 ? 1 : 0);
                glUniform1f(Uniform(program, "probeArea"), i >= 5 && i <= 7 ? 0.5f : 0);
                glUniform1f(Uniform(program, "probeDiffusePool"), i == 6 || i == 7 ? 1 : 0);
                glUniform4f(Uniform(program, "probePools"), i == 4 ? 0 : -3276.8f, 16, -3276.8f, -3276.8f);
                glUniform1f(Uniform(program, "uGroundReflectionNight"), i >= 8 && i != 9 ? 1 : 0);
                glUniform1i(Uniform(program, "nightLampCount"), i >= 8 && i <= 11 ? 1 : 0);
                glUniform4f(Uniform(program, "nightLampHeads[0]"), 0, 2.0f, -24, 1);
                glUniform3f(Uniform(program, "nightLampBeams[0]"), 0, 0, 3.65f);
                glUniform1i(Uniform(program, "nightWindowCount"), i >= 12 ? 1 : 0);
                glUniform4f(Uniform(program, "nightWindowSources[0]"), i == 12 ? -6 : 6,
                    i == 12 ? 3.4f : -0.15f, -24, i == 12 ? 0.44f : -0.56f);
                glUniform1f(Uniform(program, "nightWindowBases[0]"), -1.65f);
                glDrawArrays(4, 0, 3);
                CheckGl("Wet ground " + item.Key + "-" + names[i]);
                SaveFloatPixels(Path.Combine(sources, item.Key + "-" + names[i] + ".bin"), width, height);
            }
        }
        ProfileRossioPaving(programs["rossio-paving"], sources);
        uint calcada = programs["calcada"];
        FullscreenProgram(calcada);
        Attach(FloatTexture(7, 2560, 1440, false, true));
        glViewport(0, 0, 2560, 1440);
        for (int i = 0; i < 12; i++)
        {
            glUniform4f(Uniform(calcada, "nightLampHeads[" + i + "]"), (i - 5) * 4f, 2f, -19 - i * 2f, 1);
            glUniform3f(Uniform(calcada, "nightLampBeams[" + i + "]"), 0, 0, 3.65f);
            glUniform4f(Uniform(calcada, "nightWindowSources[" + i + "]"), (i - 5) * 4f, 3.4f, -20 - i * 2f, 0.44f);
            glUniform1f(Uniform(calcada, "nightWindowBases[" + i + "]"), -1.65f);
        }
        TimePairedSnow("High 1440p full-target wet calcada", side => {
            glUniform1i(Uniform(calcada, "nightLampCount"), side * 12);
            glUniform1i(Uniform(calcada, "nightWindowCount"), side * 12);
        }, () => glDrawArrays(4, 0, 3));
    }

    static void ProfileRossioPaving(uint program, string sources)
    {
        const int width = 1280, height = 720;
        FullscreenProgram(program);
        Attach(FloatTexture(7, width, height, false, true));
        glViewport(0, 0, width, height);
        glUniform1i(Uniform(program, "oCoastPages"), 3);
        glUniform1i(Uniform(program, "oCoastShore"), 4);
        float c = (float)Math.Cos(-0.02), s = (float)Math.Sin(-0.02);
        glUniformMatrix4fv(Uniform(program, "viewMatrix"), 1, 0,
            new float[] { 1,0,0,0, 0,c,-s,0, 0,s,c,0, 0,0,0,1 });
        glUniform3f(Uniform(program, "cameraPosition"), 0, 11.6f, 0);
        glUniform3f(Uniform(program, "uGroundWetSky"), 0.16f, 0.20f, 0.29f);
        glUniform1f(Uniform(program, "uGroundReflectionNight"), 1);
        glUniform1i(Uniform(program, "nightSurfaceActive"), 1);
        // Three fixtures on the right of the v10 Rossio survey camera.
        glUniform4f(Uniform(program, "nightLampHeads[0]"), 7.6475f, 14.1739f, -18.2242f, 1);
        glUniform4f(Uniform(program, "nightLampHeads[1]"), 30.9820f, 17.3529f, -41.1975f, 1);
        glUniform4f(Uniform(program, "nightLampHeads[2]"), 27.3748f, 17.7006f, -70.8928f, 1);
        glUniform3f(Uniform(program, "nightLampBeams[0]"), 0, 0, 3.50f);
        glUniform3f(Uniform(program, "nightLampBeams[1]"), 0, 0, 3.50f);
        glUniform3f(Uniform(program, "nightLampBeams[2]"), 0, 0, 3.13f);
        string[] names = { "clear", "rain-unlit", "rain", "storm-unlit", "storm" };
        float[] wetness = { 0, 0.319f, 0.319f, 0.427f, 0.427f };
        for (int i = 0; i < names.Length; i++)
        {
            glClear(0x4000);
            glUniform1f(Uniform(program, "uGroundWetness"), wetness[i]);
            glUniform1i(Uniform(program, "nightLampCount"), i > 0 && i % 2 == 0 ? 3 : 0);
            glDrawArrays(4, 0, 3);
            CheckGl("Rossio projected paving " + names[i]);
            SaveFloatPixels(Path.Combine(sources, "rossio-paving-" + names[i] + ".bin"), width, height);
        }
    }
}
