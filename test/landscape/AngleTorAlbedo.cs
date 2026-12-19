using System;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    public static void RunTorAlbedo(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, (programs, directory) => {
            uint program = programs["tor-albedo"];
            uint framebuffer;
            glGenFramebuffers(1, out framebuffer);
            glBindFramebuffer(0x8D40, framebuffer);
            Attach(Texture2D(0, 16, 16, null));
            glUseProgram(program);
            glViewport(0, 0, 16, 16);
            var pixels = new byte[16 * 16 * 4];
            var handle = GCHandle.Alloc(pixels, GCHandleType.Pinned);
            try {
                foreach (float footprint in new float[] { 0.06f, 0.65f })
                    for (int baseline = 0; baseline < 2; baseline++) {
                        glUniform1f(glGetUniformLocation(program, "footprint"), footprint);
                        glUniform1i(glGetUniformLocation(program, "baseline"), baseline);
                        glDrawArrays(4, 0, 3);
                        glReadPixels(0, 0, 16, 16, 0x1908, 0x1401, handle.AddrOfPinnedObject());
                        CheckGl("Monsanto albedo");
                        string name = (footprint < 0.1f ? "eye" : "air") + baseline + ".rgba";
                        File.WriteAllBytes(Path.Combine(directory, name), pixels);
                    }
            }
            finally { handle.Free(); }
        });
    }
}
