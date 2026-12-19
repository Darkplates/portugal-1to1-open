using System;
using System.IO;
using System.Globalization;

public static partial class SkyAngleSmoke
{
    public static void RunPaint(string angle, string sources)
    {
        System.Threading.Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture;
        RunWithProfile(angle, sources, false, 0, 0, false, 0, false, false, false, (programs, directory) => {
            uint framebuffer, buffer;
            glGenFramebuffers(1, out framebuffer);
            glBindFramebuffer(0x8D40, framebuffer);
            Attach(FloatTexture(7, 2560, 1440, false, true));
            glGenBuffers(1, out buffer);
            glBindBuffer(0x8892, buffer);
            glClearColor(0, 0, 0, 0);
            foreach (string file in Directory.GetFiles(directory, "*.mesh")) {
                string name = Path.GetFileNameWithoutExtension(file);
                byte[] bytes = File.ReadAllBytes(file);
                int count = bytes.Length / 28;
                DetailBufferData(0x8892, new IntPtr(bytes.Length), bytes, 0x88E4);
                Action<int> select = side => {
                    uint program = programs[side == 0 ? "before" : "after"];
                    glUseProgram(program);
                    glUniform1f(Uniform(program, "uGroundMarkingZone"), name.StartsWith("ponta-") ? 4 : 0);
                    glEnableVertexAttribArray(0);
                    glEnableVertexAttribArray(1);
                    glVertexAttribPointer(0, 3, 0x1406, 0, 28, IntPtr.Zero);
                    glVertexAttribPointer(1, 4, 0x1406, 0, 28, new IntPtr(12));
                };
                Action<int> draw = side => glDrawArrays(4, 0, count);
                glViewport(0, 0, 640, 360);
                for (int i = 0; i < 2; i++) {
                    select(i);
                    glClear(0x4000);
                    draw(i);
                    SaveFloatPixels(Path.Combine(directory, name + i + ".bin"), 640, 360);
                }
                CheckGl(name);
                if (!name.StartsWith("probe")) {
                    glViewport(0, 0, 2560, 1440);
                    TimeDetail(name, select, draw);
                }
            }
        });
    }
}
