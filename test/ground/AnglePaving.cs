using System;
using System.Collections.Generic;
using System.IO;

public static partial class SkyAngleSmoke
{
    public static void RunPaving(string angle, string sources)
    {
        RunWithProfile(angle, sources, false, 0, 0, false, 0, false, false, false, ProfilePaving);
    }

    static void ProfilePaving(Dictionary<string, uint> programs, string sources)
    {
        const int size = 256;
        uint triangle, framebuffer;
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60),
            new float[] { -1, -1, 0, 0, 0, 3, -1, 0, 2, 0, -1, 3, 0, 0, 2 }, 0x88E4);
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        Attach(FloatTexture(7, size, size, false, true));
        glViewport(0, 0, size, size);
        foreach (var item in programs)
        {
            FullscreenProgram(item.Value);
            glUniform1f(Uniform(item.Value, "uIslandPavingZone"), item.Key.StartsWith("pdl") ? 4 : 0);
            glDrawArrays(4, 0, 3);
            CheckGl("Paving " + item.Key);
            SaveFloatPixels(Path.Combine(sources, item.Key + ".bin"), size, size);
        }
    }
}
