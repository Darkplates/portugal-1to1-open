using System;
using System.Collections.Generic;
using System.IO;

public static partial class SkyAngleSmoke
{
    public static void RunTerrain(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, ProfileTerrain);
    }

    static void ProfileTerrain(Dictionary<string, uint> programs, string sources)
    {
        const int width = 256, height = 128;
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
        foreach (var item in programs)
        {
            if (item.Key == "painted-before-largest") continue;
            uint program = item.Value;
            FullscreenProgram(program);
            glUniform1i(Uniform(program, "map"), 1);
            glUniform1i(Uniform(program, "oCoastPages"), 3);
            glUniform1i(Uniform(program, "oCoastShore"), 4);
            glUniform1i(Uniform(program, "lsMask"), 5);
            glUniform1i(Uniform(program, "lsCliffCover"), 5);
            glUniform2f(Uniform(program, "lsCliffCoverSize"), 512, 0);
            glUniform4f(Uniform(program, "lsTile"), 0, 0, 512, 0);
            glUniform1f(Uniform(program, "lsQuality"), 2);
            glUniform1f(Uniform(program, "lsVolcanicEnabled"), 0);
            glViewport(0, 0, width, height);
            glDrawArrays(4, 0, 3);
            SaveFloatPixels(Path.Combine(sources, item.Key + ".bin"), width, height);
            CheckGl("Terrain probe " + item.Key);
            if (item.Key.EndsWith("-after"))
            {
                glUniform1f(Uniform(program, "lsVolcanicEnabled"), 1);
                glDrawArrays(4, 0, 3);
                SaveFloatPixels(Path.Combine(sources, item.Key.Replace("-after", "-active") + ".bin"), width, height);
                CheckGl("Enabled terrain probe " + item.Key);
            }
        }
    }
}
