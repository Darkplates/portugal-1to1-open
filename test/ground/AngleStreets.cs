using System;
using System.IO;
using System.Globalization;
using System.Collections.Generic;

public static partial class SkyAngleSmoke
{
    public static void RunStreets(string angle, string sources)
    {
        System.Threading.Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture;
        RunWithProfile(angle, sources, false, 0, 0, false, 0, false, false, false, (programs, directory) => {
            uint framebuffer, buffer, depth;
            glGenFramebuffers(1, out framebuffer);
            glBindFramebuffer(0x8D40, framebuffer);
            Attach(FloatTexture(7, 2560, 1440, false, true));
            glGenRenderbuffers(1, out depth);
            glBindRenderbuffer(0x8D41, depth);
            glRenderbufferStorage(0x8D41, 0x81A6, 2560, 1440);
            glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depth);
            glEnable(0x0B71);
            glGenBuffers(1, out buffer);
            glBindBuffer(0x8892, buffer);
            glClearColor(0,0,0,0);
            string[] keys = {"occluder","asphalt","sett","calcada","kerb","rail"};
            if (programs.ContainsKey("dirt0")) keys = new string[] {"occluder","asphalt","sett","calcada","kerb","rail","dirt"};
            if (programs.ContainsKey("bank0")) keys = new string[] {"occluder","asphalt","sett","calcada","kerb","rail","dirt","bank"};
            if (programs.ContainsKey("film0")) keys = new string[] {"occluder","asphalt","sett","calcada","kerb","rail","dirt","film"};
            foreach (string file in Directory.GetFiles(directory, "*.mesh")) {
                string name = Path.GetFileNameWithoutExtension(file);
                byte[] bytes = File.ReadAllBytes(file);
                int[] counts = new int[2 * keys.Length + 1];
                Buffer.BlockCopy(bytes, 0, counts, 0, 4 * counts.Length);
                DetailBufferData(0x8892, new IntPtr(bytes.Length), bytes, 0x88E4);
                int offset = 4 * counts.Length;
                int[] widths = {3,4,4,4};
                for (uint j = 0; j < widths.Length; j++) {
                    glEnableVertexAttribArray(j);
                    glVertexAttribPointer(j, widths[j], 0x1406, 0, 60, new IntPtr(offset));
                    offset += 4 * widths[j];
                }
                Action<int> draw = side => {
                    glClear(0x4100);
                    int start = 0;
                    if (side == 1) for (int j = 1; j <= keys.Length; j++) start += counts[j];
                    for (int j = 0; j < keys.Length; j++) {
                        int count = counts[side*keys.Length+j+1];
                        if (count == 0) continue;
                        uint p = programs[keys[j]+side];
                        glUseProgram(p);
                        if (j == 1 || j == 3)
                            glUniform1f(Uniform(p, j == 1 ? "uGroundMarkingZone" : "uIslandPavingZone"), counts[0]);
                        glDrawArrays(4, start, count);
                        start += count;
                    }
                };
                glViewport(0, 0, 960, 540);
                for (int i = 0; i < 2; i++) {
                    draw(i);
                    SaveFloatPixels(Path.Combine(directory, name + i + ".bin"), 960, 540);
                }
                CheckGl(name);
                if (!name.StartsWith("probe-")) {
                    glViewport(0, 0, 2560, 1440);
                    TimeDetail(name, _ => {}, draw);
                }
            }
        });
    }
}
