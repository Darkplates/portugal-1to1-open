using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")]
    static extern void glGetActiveUniform(uint program, uint index, int capacity, out int length,
        out int size, out uint type, StringBuilder name);

    public static void RunMaterialBudget(string angleDirectory, string sources)
    {
        const int webGL2Minimum = 16;
        var failures = new List<string>();
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, null,
            (id, program, error) => {
                var name = File.ReadAllText(Path.Combine(sources, id + ".name.txt"));
                if (error != null) {
                    var message = name + ": " + error.Trim();
                    Console.WriteLine(message);
                    failures.Add(message);
                    return;
                }
                var fragment = File.ReadAllText(Path.Combine(sources, id + ".frag.glsl"));
                int count = FragmentTextureUnits(program, fragment);
                Console.WriteLine(count + "  " + name);
                if (count > webGL2Minimum) failures.Add(name + ": " + count + " fragment texture units");
            });
        if (failures.Count > 0) throw new InvalidOperationException(String.Join("\n", failures));
    }

    static int FragmentTextureUnits(uint program, string fragment)
    {
        // Reflect active uniforms to avoid counting samplers in inactive Three
        // defines or unused functions. Ignore vertex-only texture declarations.
        var names = new HashSet<string>();
        foreach (Match declaration in Regex.Matches(fragment, @"\buniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w+\s+([^;]+);")) {
            foreach (var field in declaration.Groups[1].Value.Split(',')) {
                names.Add(Regex.Match(field, @"\w+").Value);
            }
        }
        int uniforms, capacity, total = 0;
        glGetProgramiv(program, 0x8B86, out uniforms);
        glGetProgramiv(program, 0x8B87, out capacity);
        var nameBuffer = new StringBuilder(capacity);
        for (uint index = 0; index < uniforms; index++) {
            int length, size;
            uint type;
            glGetActiveUniform(program, index, capacity, out length, out size, out type, nameBuffer);
            var name = nameBuffer.ToString().Split('[')[0];
            if (names.Contains(name)) total += size;
        }
        return total;
    }
}
