using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glUniform1fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glUniform2fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glUniform4fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glPixelStorei(uint parameter, int value);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate void TranslatedSource(uint shader, int capacity, out int length, StringBuilder source);

    public static void RunTerrainCompile(string angleDirectory, string directory, string[] variants)
    {
        if (!SetDllDirectory(angleDirectory)) throw new InvalidOperationException("SetDllDirectory");
        IntPtr display = eglGetDisplay(IntPtr.Zero), config;
        int major, minor, count;
        Check(display != IntPtr.Zero, "eglGetDisplay");
        Check(eglInitialize(display, out major, out minor) != 0, "eglInitialize");
        try
        {
            Check(eglBindAPI(0x30A0) != 0, "eglBindAPI");
            Check(eglChooseConfig(display, new[] { 0x3033, 1, 0x3040, 0x40, 0x3024, 8, 0x3023, 8,
                0x3022, 8, 0x3021, 8, 0x3038 }, out config, 1, out count) != 0 && count > 0, "eglChooseConfig");
            bool pixels = Directory.GetFiles(directory, "*.tile").Length != 0;
            int side = pixels ? 256 : 16;
            var surface = eglCreatePbufferSurface(display, config, new[] { 0x3057, side, 0x3056, side, 0x3038 });
            Check(surface != IntPtr.Zero, "eglCreatePbufferSurface");
            var context = eglCreateContext(display, config, IntPtr.Zero, new[] { 0x3098, 3, 0x3038 });
            Check(context != IntPtr.Zero, "eglCreateContext");
            Check(eglMakeCurrent(display, surface, surface, context) != 0, "eglMakeCurrent");
            if (pixels)
            {
                uint target, framebuffer;
                glGenTextures(1, out target);
                glBindTexture(0x0DE1, target);
                glTexImage2D(0x0DE1, 0, 0x8058, side, side, 0, 0x1908, 0x1401, null);
                glGenFramebuffers(1, out framebuffer);
                glBindFramebuffer(0x8D40, framebuffer);
                Attach(target);
            }
            Console.WriteLine(Marshal.PtrToStringAnsi(glGetString(0x1F01)));
            var programs = new System.Collections.Generic.Dictionary<string, uint>();
            foreach (string name in variants)
            {
                var watch = Stopwatch.StartNew();
                uint vertex = Compile(Path.Combine(directory, name + ".vert.glsl"), 0x8B31);
                uint fragment = Compile(Path.Combine(directory, name + ".frag.glsl"), 0x8B30);
                double translationMs = watch.Elapsed.TotalMilliseconds;
                watch.Restart();
                uint program = glCreateProgram();
                glAttachShader(program, vertex);
                glAttachShader(program, fragment);
                double linkStart = TerrainCpuMs();
                glLinkProgram(program);
                int linked;
                glGetProgramiv(program, 0x8B82, out linked);
                if (linked == 0)
                {
                    var log = new StringBuilder(16000);
                    int length;
                    glGetProgramInfoLog(program, log.Capacity, out length, log);
                    throw new InvalidOperationException(name + ": " + log);
                }
                Console.WriteLine(string.Format(CultureInfo.InvariantCulture,
                    "{0}: GLSL translation {1:F1} ms, link {2:F1} ms (CPU {3:F1} ms)", name, translationMs,
                    watch.Elapsed.TotalMilliseconds, TerrainCpuMs() - linkStart));
                DumpTerrainHlsl(fragment, Path.Combine(directory, name + ".hlsl"));
                programs.Add(name, program);
                glDeleteShader(vertex);
                glDeleteShader(fragment);
            }
            if (pixels)
                foreach (string fixture in Directory.GetFiles(directory, "*.tile")) CompareTerrainFixture(fixture, programs, side);
            foreach (uint program in programs.Values) glDeleteProgram(program);
        }
        finally { eglTerminate(display); }
    }

    static double TerrainCpuMs()
    {
        using (var process = Process.GetCurrentProcess()) return process.TotalProcessorTime.TotalMilliseconds;
    }

    static void DumpTerrainHlsl(uint shader, string path)
    {
        IntPtr entry = eglGetProcAddress("glGetTranslatedShaderSourceANGLE");
        if (entry == IntPtr.Zero) return;
        int size;
        glGetShaderiv(shader, 0x93A0, out size); // GL_TRANSLATED_SHADER_SOURCE_LENGTH_ANGLE
        if (size <= 1) return;
        var source = new StringBuilder(size);
        var translate = (TranslatedSource)Marshal.GetDelegateForFunctionPointer(entry, typeof(TranslatedSource));
        translate(shader, size, out size, source);
        File.WriteAllText(path, source.ToString());
    }

    static string TerrainString(BinaryReader input)
    {
        return Encoding.UTF8.GetString(input.ReadBytes(input.ReadInt32()));
    }

    static void TerrainUniform(uint program, string name, float[] buffer)
    {
        int location = Uniform(program, name);
        if (name == "uGroundLoopStart") glUniform1i(location, (int)buffer[0]);
        else if (name == "lsNativeKind") glUniform1fv(location, buffer.Length, buffer);
        else if (name == "oCoastCorners") glUniform2fv(location, buffer.Length / 2, buffer);
        else if (name == "lsCoverEdge" || name == "oRegionA" || name == "oRegionB")
            glUniform4fv(location, buffer.Length / 4, buffer);
        else SetFloats(program, name, buffer);
    }

    static void CompareTerrainFixture(string path, System.Collections.Generic.Dictionary<string, uint> programs, int side)
    {
        using (var input = new BinaryReader(File.OpenRead(path)))
        {
            string layout = TerrainString(input);
            var pair = new[] { programs[layout + "-before"], programs[layout + "-after"] };
            int vertices = input.ReadInt32(), indices = input.ReadInt32();
            uint vbo, ibo;
            glGenBuffers(1, out vbo);
            glBindBuffer(0x8892, vbo);
            DetailBufferData(0x8892, new IntPtr(vertices * 32), input.ReadBytes(vertices * 32), 0x88E4);
            glGenBuffers(1, out ibo);
            glBindBuffer(0x8893, ibo);
            DetailBufferData(0x8893, new IntPtr(indices * 4), input.ReadBytes(indices * 4), 0x88E4);
            int uniformCount = input.ReadInt32();
            for (int i = 0; i < uniformCount; i++)
            {
                string name = TerrainString(input);
                var buffer = ReadDetailFloats(input, input.ReadInt32());
                foreach (uint program in pair)
                {
                    glUseProgram(program);
                    TerrainUniform(program, name, buffer);
                }
            }
            var textures = new uint[input.ReadInt32()];
            glPixelStorei(0x0CF5, 1); // GL_UNPACK_ALIGNMENT, needed for red texture rows.
            for (int slot = 0; slot < textures.Length; slot++)
            {
                string name = TerrainString(input);
                int width = input.ReadInt32(), height = input.ReadInt32(), layers = input.ReadInt32();
                bool red = input.ReadInt32() != 0, array = input.ReadInt32() != 0;
                bool mips = input.ReadInt32() != 0, linear = input.ReadInt32() != 0;
                var bytes = input.ReadBytes(width * height * layers * (red ? 1 : 4));
                uint target = array ? 0x8C1Au : 0x0DE1u, format = red ? 0x1903u : 0x1908u;
                int internalFormat = red ? 0x8229 : name == "map" ? 0x8C43 : 0x8058;
                glGenTextures(1, out textures[slot]);
                glActiveTexture(0x84C0u + (uint)slot);
                glBindTexture(target, textures[slot]);
                ConfigureTexture(target, name == "oFoamPattern" || name == "lsDetailMap" ? 0x2901 : 0x812F);
                if (array) glTexImage3D(target, 0, internalFormat, width, height, layers, 0, format, 0x1401, bytes);
                else glTexImage2D(target, 0, internalFormat, width, height, 0, format, 0x1401, bytes);
                if (mips) glGenerateMipmap(target);
                glTexParameteri(target, 0x2800, linear ? 0x2601 : 0x2600);
                glTexParameteri(target, 0x2801, mips ? 0x2703 : linear ? 0x2601 : 0x2600);
                foreach (uint program in pair)
                {
                    glUseProgram(program);
                    glUniform1i(Uniform(program, name), slot);
                }
            }
            CheckGl("terrain fixture upload");
            var results = new byte[2][];
            glViewport(0, 0, side, side);
            for (int variant = 0; variant < pair.Length; variant++)
            {
                uint program = pair[variant];
                glUseProgram(program);
                // Supply a neutral, fixed world and view basis for the isolated patch-chain draw.
                var identity = new float[] { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 };
                TerrainUniform(program, "modelMatrix", identity);
                TerrainUniform(program, "viewMatrix", identity);
                for (int attrib = 0; attrib < 3; attrib++)
                {
                    int at = glGetAttribLocation(program, new[] { "position", "normal", "uv" }[attrib]);
                    if (at < 0) continue;
                    glEnableVertexAttribArray((uint)at);
                    glVertexAttribPointer((uint)at, attrib == 2 ? 2 : 3, 0x1406, 0, 32, new IntPtr(attrib * 12));
                }
                glClearColor(0, 0, 0, 0);
                glClear(0x4000);
                glDrawElements(4, indices, 0x1405, IntPtr.Zero);
                results[variant] = new byte[side * side * 4];
                var pin = GCHandle.Alloc(results[variant], GCHandleType.Pinned);
                try { glReadPixels(0, 0, side, side, 0x1908, 0x1401, pin.AddrOfPinnedObject()); }
                finally { pin.Free(); }
                CheckGl("terrain fixture readback");
            }
            int maximum = 0, changed = 0, drawn = 0;
            for (int i = 0; i < results[0].Length; i++)
            {
                int delta = Math.Abs(results[0][i] - results[1][i]);
                if (delta != 0) changed++;
                maximum = Math.Max(maximum, delta);
                if (i % 4 == 3 && results[0][i] != 0) drawn++;
            }
            Console.WriteLine("{0}: {1} drawn pixels, {2} changed channels, max delta {3}",
                Path.GetFileNameWithoutExtension(path), drawn, changed, maximum);
            if (drawn == 0 || maximum > 1) throw new InvalidOperationException("Terrain pixel comparison failed: " + path);
            for (int i = 0; i < textures.Length; i++) glDeleteTextures(1, ref textures[i]);
            glDeleteBuffers(1, ref ibo);
            glDeleteBuffers(1, ref vbo);
        }
    }
}
