using System;

public static partial class SkyAngleSmoke
{
    public static void RunGranite(string angleDirectory, string sources, float east, float north)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false,
            (programs, directory) =>
        {
            const int width = 1280, height = 720;
            uint triangle, framebuffer;
            glGenBuffers(1, out triangle);
            glBindBuffer(0x8892, triangle);
            glBufferData(0x8892, new IntPtr(60),
                new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
            glGenFramebuffers(1, out framebuffer);
            glBindFramebuffer(0x8D40, framebuffer);
            Attach(FloatTexture(7, width, height, false, true));
            Texture2D(5, 1, 1, new byte[] { 214,51,0,216 });
            glViewport(0, 0, width, height);
            var pair = new[] { programs["baseline"], programs["granite"] };
            foreach (float span in new[] { 34f, 260f })
            {
                TimePairedSnow("High terrain, " + span + " m span", side =>
                {
                    uint program = pair[side];
                    FullscreenProgram(program);
                    glUniform1i(Uniform(program, "lsGraniteCover"), 5);
                    glUniform1f(Uniform(program, "lsGraniteSide"), 1);
                    glUniform1f(Uniform(program, "lsQuality"), 2);
                    glUniform4f(Uniform(program, "lsTile"), east, north, 512, 4);
                    glUniform1f(Uniform(program, "testSpan"), span);
                }, () => glDrawArrays(4, 0, 3));
            }
            CheckGl("High granite terrain");
        });
    }
}
