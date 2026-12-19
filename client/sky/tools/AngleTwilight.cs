using System;
using System.Collections.Generic;
using System.IO;

public static partial class SkyAngleSmoke
{
    public static void RunTwilight(string angleDirectory, string sources, int siteCount,
        int viewWidth, int viewHeight, int atlasWidth, int atlasHeight)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false,
            (programs, directory) => ProfileTwilight(programs, directory, siteCount,
                viewWidth, viewHeight, atlasWidth, atlasHeight));
    }

    static void ProfileTwilight(Dictionary<string, uint> programs, string sources, int siteCount,
        int viewWidth, int viewHeight, int atlasWidth, int atlasHeight)
    {
        uint framebuffer, triangle;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60), new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        uint screen = FloatTexture(7, Math.Max(256, atlasWidth), Math.Max(viewHeight, atlasHeight));
        uint readback = FloatTexture(7, 8, 8, false, true);
        for (int site = 0; site < siteCount; site++)
        {
            var uniforms = LookUniforms(Path.Combine(sources, "twilight-" + site + ".txt"));
            var textures = new uint[4];
            Action<uint> setup = program => {
                FullscreenProgram(program);
                LookTexture(program, "tTransmittance", 0, textures[0]);
                LookTexture(program, "tSkyMulti", 1, textures[1]);
                LookTexture(program, "portugalSkyView", 2, textures[2]);
                LookTexture(program, "tSkyView", 2, textures[2]);
                LookTexture(program, "portugalAerial", 3, textures[3]);
                foreach (var uniform in uniforms) SetFloats(program, uniform.Key, uniform.Value);
            };
            Attach(screen);
            string[] names = { "transmittance", "multiple", "view", "aerial" };
            int[] widths = { 256, 32, viewWidth, atlasWidth }, heights = { 64, 32, viewHeight, atlasHeight };
            for (int pass = 0; pass < names.Length; pass++)
            {
                setup(programs[names[pass]]);
                LookDraw(widths[pass], heights[pass]);
                // Copy into the same half-float format and filter as the game LUTs.
                textures[pass] = FloatTexture(pass, widths[pass], heights[pass], true);
            }
            Attach(readback);
            foreach (var name in new[] { "land", "sea" })
            {
                setup(programs[name]);
                LookDraw(8, 8);
                SaveFloatPixels(Path.Combine(sources, name + "-" + site + ".bin"), 8, 8);
            }
            glDeleteTextures(textures.Length, textures);
        }
    }

    [System.Runtime.InteropServices.DllImport("libGLESv2")]
    static extern void glDeleteTextures(int count, uint[] textures);
}
