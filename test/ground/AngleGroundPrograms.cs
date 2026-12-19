using System;
using System.IO;

public static partial class SkyAngleSmoke
{
    // Use the same ANGLE context as the link diagnostics. Compile both
    // stages of each material without the expensive D3D link optimiser.
    public static void CompileGroundPrograms(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false,
            (programs, directory) =>
            {
                string[] paths = Directory.GetFiles(directory, "*.vs.glsl");
                Array.Sort(paths, StringComparer.Ordinal);
                foreach (string path in paths)
                {
                    string name = Path.GetFileName(path).Replace(".vs.glsl", "");
                    uint vertex = Compile(path, 0x8B31);
                    try
                    {
                        uint fragment = Compile(Path.Combine(directory, name + ".fs.glsl"), 0x8B30);
                        glDeleteShader(fragment);
                    }
                    finally
                    {
                        glDeleteShader(vertex);
                    }
                    Console.WriteLine(name + " compiled");
                }
            });
    }
}
