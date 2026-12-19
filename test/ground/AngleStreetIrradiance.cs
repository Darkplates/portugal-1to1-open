using System;
using System.Collections.Generic;
using System.IO;

public static partial class SkyAngleSmoke
{
    public static void RunStreetIrradiance(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, ProfileStreetIrradiance);
    }

    static void ProfileStreetIrradiance(Dictionary<string, uint> programs, string sources)
    {
        const int width = 2560, height = 1440;
        uint triangle, framebuffer;
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60),
            new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        Attach(FloatTexture(7, width, height, false, true));

        var paired = new[] { programs["legacy"], programs["profile"] };
        Action<int, float, bool> select = (side, night, road) =>
        {
            uint program = paired[side];
            FullscreenProgram(program);
            glUniformMatrix4fv(Uniform(program, "viewMatrix"), 1, 0,
                new float[] { 1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1 });
            glUniform1f(Uniform(program, "uStreetPoolNight"), night);
            glUniform1f(Uniform(program, "probeArea"), 0.25f);
            glUniform4f(Uniform(program, "probePools"), road ? -13 : -3276.8f, 20, 13, 20);
            glUniform2f(Uniform(program, "probeProfiles"), road ? 2 : 0, road ? 3 : 0);
            glUniform3f(Uniform(program, "probeIrradiance"), 0.065f, 0.05f, 0.034f);
        };
        glViewport(0, 0, 128, 64);
        for (int night = 0; night < 2; night++) {
            for (int side = 0; side < 2; side++) {
                select(side, night, true);
                glDrawArrays(4, 0, 3);
                SaveFloatPixels(Path.Combine(sources, "street-" + side + "-" + night + ".bin"), 128, 64);
                CheckGl("Street irradiance readback");
            }
        }

        glViewport(0, 0, width, height);
        TimeDetail("1440p paved area", side => select(side, 1, false), _ => glDrawArrays(4, 0, 3));
        TimeDetail("1440p road with two models", side => select(side, 1, true), _ => glDrawArrays(4, 0, 3));
    }
}
