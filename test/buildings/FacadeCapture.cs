using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class FacadeCapture
{
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool SetDllDirectory(string path);
    [DllImport("libEGL")] static extern IntPtr eglGetDisplay(IntPtr window);
    [DllImport("libEGL")] static extern int eglInitialize(IntPtr display, out int major, out int minor);
    [DllImport("libEGL")] static extern int eglBindAPI(int api);
    [DllImport("libEGL")] static extern int eglChooseConfig(IntPtr display, int[] attributes, out IntPtr config, int max, out int count);
    [DllImport("libEGL")] static extern IntPtr eglCreatePbufferSurface(IntPtr display, IntPtr config, int[] attributes);
    [DllImport("libEGL")] static extern IntPtr eglCreateContext(IntPtr display, IntPtr config, IntPtr share, int[] attributes);
    [DllImport("libEGL")] static extern int eglMakeCurrent(IntPtr display, IntPtr draw, IntPtr read, IntPtr context);
    [DllImport("libEGL")] static extern int eglTerminate(IntPtr display);
    [DllImport("libEGL")] static extern IntPtr eglGetProcAddress(string name);
    [DllImport("libGLESv2")] static extern IntPtr glGetString(int parameter);
    [DllImport("libGLESv2")] static extern uint glCreateShader(uint type);
    [DllImport("libGLESv2")] static extern void glShaderSource(uint shader, int count,
        [MarshalAs(UnmanagedType.LPArray, ArraySubType=UnmanagedType.LPStr)] string[] sources, int[] lengths);
    [DllImport("libGLESv2")] static extern void glCompileShader(uint shader);
    [DllImport("libGLESv2")] static extern void glGetShaderiv(uint shader, uint key, out int status);
    [DllImport("libGLESv2")] static extern void glGetShaderInfoLog(uint shader, int max, out int length, StringBuilder log);
    [DllImport("libGLESv2")] static extern uint glCreateProgram();
    [DllImport("libGLESv2")] static extern void glAttachShader(uint program, uint shader);
    [DllImport("libGLESv2")] static extern void glLinkProgram(uint program);
    [DllImport("libGLESv2")] static extern void glGetProgramiv(uint program, uint key, out int status);
    [DllImport("libGLESv2")] static extern void glGetProgramInfoLog(uint program, int max, out int length, StringBuilder log);
    [DllImport("libGLESv2")] static extern void glUseProgram(uint program);
    [DllImport("libGLESv2")] static extern void glViewport(int x, int y, int width, int height);
    [DllImport("libGLESv2")] static extern void glEnable(uint capability);
    [DllImport("libGLESv2")] static extern void glDisable(uint capability);
    [DllImport("libGLESv2")] static extern void glFinish();
    [DllImport("libGLESv2")] static extern void glDrawArrays(uint mode, int first, int count);
    [DllImport("libGLESv2")] static extern void glDrawElements(uint mode, int count, uint type, IntPtr indices);
    [DllImport("libGLESv2")] static extern void glReadPixels(int x, int y, int w, int h, uint format, uint type, IntPtr output);
    [DllImport("libGLESv2")] static extern void glClearColor(float r, float g, float b, float a);
    [DllImport("libGLESv2")] static extern void glClear(uint mask);
    [DllImport("libGLESv2")] static extern void glGenTextures(int count, out uint texture);
    [DllImport("libGLESv2")] static extern void glBindTexture(uint target, uint texture);
    [DllImport("libGLESv2")] static extern void glActiveTexture(uint unit);
    [DllImport("libGLESv2")] static extern void glTexParameteri(uint target, uint key, int value);
    [DllImport("libGLESv2")] static extern void glTexParameterf(uint target, uint key, float value);
    [DllImport("libGLESv2")] static extern void glTexImage2D(uint target, int level, int internalFormat, int w, int h, int border, uint format, uint type, byte[] pixels);
    [DllImport("libGLESv2")] static extern void glTexImage3D(uint target, int level, int internalFormat, int w, int h, int layers, int border, uint format, uint type, byte[] pixels);
    [DllImport("libGLESv2")] static extern void glGenerateMipmap(uint target);
    [DllImport("libGLESv2")] static extern int glGetUniformLocation(uint program, string name);
    [DllImport("libGLESv2")] static extern void glUniform1i(int location, int value);
    [DllImport("libGLESv2")] static extern void glUniform1f(int location, float value);
    [DllImport("libGLESv2")] static extern void glUniform2fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glUniform3fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glUniform4fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glGenBuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glDeleteBuffers(int count, ref uint buffer);
    [DllImport("libGLESv2")] static extern void glGenVertexArrays(int count, out uint array);
    [DllImport("libGLESv2")] static extern void glBindVertexArray(uint array);
    [DllImport("libGLESv2")] static extern void glDeleteVertexArrays(int count, ref uint array);
    [DllImport("libGLESv2")] static extern void glGetIntegerv(uint key, out int value);
    [DllImport("libGLESv2")] static extern void glGetFloatv(uint key, out float value);
    [DllImport("libGLESv2")] static extern void glBindBuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern void glBufferData(uint target, IntPtr size, byte[] data, uint usage);
    [DllImport("libGLESv2")] static extern int glGetAttribLocation(uint program, string name);
    [DllImport("libGLESv2")] static extern void glEnableVertexAttribArray(uint index);
    [DllImport("libGLESv2")] static extern void glDisableVertexAttribArray(uint index);
    [DllImport("libGLESv2")] static extern void glVertexAttribPointer(uint index, int size, uint type, byte normalized, int stride, IntPtr offset);
    [DllImport("libGLESv2")] static extern uint glGetError();
    [DllImport("libGLESv2")] static extern void glGenFramebuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glBindFramebuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern uint glCheckFramebufferStatus(uint target);
    [DllImport("libGLESv2")] static extern void glFramebufferTexture2D(uint target, uint attachment, uint textarget, uint texture, int level);
    [DllImport("libGLESv2")] static extern void glGenRenderbuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glBindRenderbuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern void glRenderbufferStorage(uint target, uint format, int width, int height);
    [DllImport("libGLESv2")] static extern void glFramebufferRenderbuffer(uint target, uint attachment, uint bufferTarget, uint buffer);

    static void Framebuffer(int width, int height)
    {
        uint framebuffer, color, depth;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenTextures(1, out color);
        glActiveTexture(0x84C1);
        glBindTexture(0x0DE1, color);
        glTexImage2D(0x0DE1, 0, 0x8058, width, height, 0, 0x1908, 0x1401, null);
        glFramebufferTexture2D(0x8D40, 0x8CE0, 0x0DE1, color, 0);
        glBindTexture(0x0DE1, 0);
        glActiveTexture(0x84C0);
        glGenRenderbuffers(1, out depth);
        glBindRenderbuffer(0x8D41, depth);
        glRenderbufferStorage(0x8D41, 0x81A6, width, height);
        glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depth);
        Check(glCheckFramebufferStatus(0x8D40) == 0x8CD5, "Incomplete offscreen framebuffer");
    }

    static void Check(bool success, string operation)
    {
        if (!success) throw new InvalidOperationException(operation);
    }

    static uint Compile(string file, uint type)
    {
        var shader = glCreateShader(type);
        glShaderSource(shader, 1, new[] { File.ReadAllText(file) }, null);
        var compile = Stopwatch.StartNew();
        glCompileShader(shader);
        int status, length;
        glGetShaderiv(shader, 0x8B81, out status);
        Console.WriteLine("Shader compile " + Path.GetFileName(file) + ": " + compile.ElapsedMilliseconds + " ms");
        var log = new StringBuilder(16000);
        glGetShaderInfoLog(shader, log.Capacity, out length, log);
        Check(status != 0, Path.GetFileName(file) + ": " + log);
        return shader;
    }

    static uint Program(string prefix)
    {
        var program = glCreateProgram();
        glAttachShader(program, Compile(prefix + ".vert", 0x8B31));
        glAttachShader(program, Compile(prefix + ".frag", 0x8B30));
        var link = Stopwatch.StartNew();
        glLinkProgram(program);
        int status, length;
        glGetProgramiv(program, 0x8B82, out status);
        Console.WriteLine("Program link " + Path.GetFileName(prefix) + ": " + link.ElapsedMilliseconds + " ms");
        var log = new StringBuilder(16000);
        glGetProgramInfoLog(program, log.Capacity, out length, log);
        Check(status != 0, prefix + ": " + log);
        if (length > 0) Console.WriteLine(prefix + ": " + log);
        return program;
    }

    class DrawBatch
    {
        public uint Program, Buffer, Index, Array;
        public int Count;
    }

    static void DrawTriangles(int count, uint index)
    {
        if (index != 0) glDrawElements(4, count, 0x1405, IntPtr.Zero);
        else glDrawArrays(4, 0, count);
    }

    delegate void QueryIds(int count, uint[] ids);
    delegate void BeginQuery(uint target, uint id);
    delegate void EndQuery(uint target);
    delegate void QueryResult(uint id, uint parameter, out ulong value);

    static T Extension<T>(string name) where T : class
    {
        return (T)(object)Marshal.GetDelegateForFunctionPointer(eglGetProcAddress(name), typeof(T));
    }

    static void ProfileFrames(List<DrawBatch> batches, int[] counts)
    {
        if (!Marshal.PtrToStringAnsi(glGetString(0x1F03)).Contains("GL_EXT_disjoint_timer_query"))
        {
            Console.WriteLine("GPU timestamps unavailable");
            return;
        }
        var offsets = new int[counts.Length+1];
        for (int i=0; i<counts.Length; i++)
        {
            Check(counts[i] > 0, "Invalid profiled frame draw count");
            offsets[i+1] = offsets[i]+counts[i];
        }
        Check(offsets[counts.Length] == batches.Count, "Invalid profile draw counts");
        Action<int> render = variant =>
        {
            glClear(0x4100);
            int first = offsets[variant], last = offsets[variant+1];
            for (int i = first; i < last; i++)
            {
                var batch = batches[i];
                glUseProgram(batch.Program);
                glBindVertexArray(batch.Array);
                DrawTriangles(batch.Count, batch.Index);
            }
        };
        for (int i = 0; i < 24; i++)
        {
            for (int v=0; v<counts.Length; v++) render(v);
        }
        glFinish();
        int disjoint;
        glGetIntegerv(0x8FBB, out disjoint);
        const uint elapsed = 0x88BF;
        var generate = Extension<QueryIds>("glGenQueriesEXT");
        var delete = Extension<QueryIds>("glDeleteQueriesEXT");
        var begin = Extension<BeginQuery>("glBeginQueryEXT");
        var end = Extension<EndQuery>("glEndQueryEXT");
        var result = Extension<QueryResult>("glGetQueryObjectui64vEXT");
        const int frames = 120;
        var ids = new uint[frames * counts.Length];
        var samples = Array.ConvertAll(counts, n=>new double[frames]);
        Func<int, int> variantOf = i => counts.Length==2 ? (((i+1)&2)==0 ? 0 : 1) :
            (i/counts.Length+i%counts.Length)%counts.Length;
        generate(ids.Length, ids);
        try
        {
            for (int i = 0; i < ids.Length; i++)
            {
                begin(elapsed, ids[i]);
                render(variantOf(i));
                end(elapsed);
            }
            for (int i = 0; i < ids.Length; i++)
            {
                ulong nanoseconds;
                result(ids[i], 0x8866, out nanoseconds);
                samples[variantOf(i)][i/counts.Length] = nanoseconds / 1000000.0;
            }
            glGetIntegerv(0x8FBB, out disjoint);
            Check(disjoint == 0 && glGetError() == 0, "Invalid ANGLE GPU timestamps");
        }
        finally { delete(ids.Length, ids); }
        for (int i = 0; i < samples.Length; i++)
        {
            Array.Sort(samples[i]);
            Console.WriteLine(string.Format(System.Globalization.CultureInfo.InvariantCulture,
                "GPU {0}: {1} draws, {2} queries, p50 {3:F4} ms, p95 {4:F4} ms",
                i == 0 ? "baseline" : counts.Length==3 && i==1 ? "middle" : "candidate", counts[i],
                frames, samples[i][frames / 2 - 1], samples[i][(int)Math.Ceiling(.95 * frames) - 1]));
        }
        render(counts.Length-1);
    }

    static void Draw(string data, uint[] programs, string[][] layouts, int timedDraws = 0, int pairedSplit = 0, int profileRepeats = 1, int[] variants = null)
    {
        bool profileFrame = pairedSplit > 0 || variants != null;
        using (var read = new BinaryReader(File.OpenRead(data)))
        {
            int batches = read.ReadInt32();
            var profileBatches = profileFrame ? new List<DrawBatch>(batches) : null;
            uint buffer = 0;
            if (!profileFrame) glGenBuffers(1, out buffer);
            for (int batch = 0; batch < batches; batch++)
            {
                int kind = read.ReadInt32(), count = read.ReadInt32();
                bool indexed = count < 0;
                count = Math.Abs(count);
                int vertexCount = indexed ? read.ReadInt32() : count;
                var layout = layouts[kind];
                var program = programs[kind];
                DrawBatch frameBatch = null;
                if (profileFrame)
                {
                    uint array;
                    glGenVertexArrays(1, out array);
                    glBindVertexArray(array);
                    glGenBuffers(1, out buffer);
                    frameBatch = new DrawBatch { Program = program, Buffer = buffer, Array = array, Count = count };
                    profileBatches.Add(frameBatch);
                }
                glBindBuffer(0x8892, buffer);
                glUseProgram(program);
                int stride = 0;
                foreach (var column in layout) stride += int.Parse(column.Substring(0, 1)) * 4;
                var vertices = read.ReadBytes(stride * vertexCount);
                Check(vertices.Length == stride * vertexCount, "Truncated capture vertices");
                glBufferData(0x8892, new IntPtr(vertices.Length), vertices, 0x88E4);
                uint index = 0;
                if (indexed)
                {
                    var indices = read.ReadBytes(count * 4);
                    Check(indices.Length == count * 4, "Truncated capture indices");
                    glGenBuffers(1, out index);
                    glBindBuffer(0x8893, index);
                    glBufferData(0x8893, new IntPtr(indices.Length), indices, 0x88E4);
                    if (frameBatch != null) frameBatch.Index = index;
                }
                int offset = 0;
                foreach (var column in layout)
                {
                    int size = int.Parse(column.Substring(0, 1));
                    int attribute = glGetAttribLocation(program, column.Substring(1));
                    if (attribute >= 0)
                    {
                        glEnableVertexAttribArray((uint)attribute);
                        glVertexAttribPointer((uint)attribute, size, 0x1406, 0, stride, new IntPtr(offset));
                    }
                    offset += size * 4;
                }
                DrawTriangles(count, index);
                if (timedDraws > 0)
                {
                    // Draw against the same target without inter-draw depth
                    // rejection. Time submission plus GPU completion, without uploads.
                    glDisable(0x0B71);
                    glFinish();
                    var watch = Stopwatch.StartNew();
                    for (int i = 0; i < timedDraws; i++) DrawTriangles(count, index);
                    glFinish();
                    watch.Stop();
                    glEnable(0x0B71);
                    Console.WriteLine("{0} batch {1}: {2:F4} ms/draw over {3} draws",
                        Path.GetFileNameWithoutExtension(data), batch, watch.Elapsed.TotalMilliseconds / timedDraws, timedDraws);
                }
                if (!profileFrame)
                {
                    if (index != 0) glDeleteBuffers(1, ref index);
                    foreach (var column in layout)
                    {
                        int attribute = glGetAttribLocation(program, column.Substring(1));
                        if (attribute >= 0) glDisableVertexAttribArray((uint)attribute);
                    }
                }
            }
            if (profileFrame)
            {
                for (int repeat = 0; repeat < profileRepeats; repeat++)
                {
                    if (profileRepeats > 1) Console.WriteLine("Paired GPU sample {0}/{1}", repeat + 1, profileRepeats);
                    ProfileFrames(profileBatches,variants ?? new[] {pairedSplit,batches-pairedSplit});
                }
                glBindVertexArray(0);
                foreach (var batch in profileBatches)
                {
                    glDeleteVertexArrays(1, ref batch.Array);
                    glDeleteBuffers(1, ref batch.Buffer);
                    if (batch.Index != 0) glDeleteBuffers(1, ref batch.Index);
                }
            }
            else glDeleteBuffers(1, ref buffer);
        }
    }

    static int IsolatedPixels(byte[] rgba, int width, int height)
    {
        int count = 0;
        for (int y = 1; y < height - 1; y++)
        for (int x = 1; x < width / 2; x++)
        {
            int i = (y * width + x) * 4;
            int left = rgba[i - 4], right = rgba[i + 4], below = rgba[i - width * 4], above = rgba[i + width * 4];
            int low = Math.Min(Math.Min(left, right), Math.Min(below, above));
            int high = Math.Max(Math.Max(left, right), Math.Max(below, above));
            if (high - low <= 5 && (rgba[i] < low - 20 || rgba[i] > high + 20)) count++;
        }
        return count;
    }

    static float[] ReadFloats(string inputs, string file)
    {
        byte[] bytes = File.ReadAllBytes(Path.Combine(inputs, file));
        float[] result = new float[bytes.Length / 4];
        Buffer.BlockCopy(bytes, 0, result, 0, bytes.Length);
        return result;
    }

    static void Atlas(string inputs, uint[] programs)
    {
        if (!File.Exists(Path.Combine(inputs, "atlas.bin"))) return;
        uint texture;
        int[] sizes = Array.ConvertAll(File.ReadAllLines(Path.Combine(inputs, "atlas-size.txt")), int.Parse);
        glActiveTexture(0x84C2);
        glGenTextures(1, out texture);
        glBindTexture(0x0DE1, texture);
        glTexParameteri(0x0DE1, 0x2800, 0x2601);
        glTexParameteri(0x0DE1, 0x2801, 0x2601);
        glTexImage2D(0x0DE1, 0, 0x8C43, sizes[0], sizes[1], 0, 0x1908, 0x1401, File.ReadAllBytes(Path.Combine(inputs, "atlas.bin")));
        if (sizes.Length == 4)
        {
            glActiveTexture(0x84C3);
            glGenTextures(1, out texture);
            glBindTexture(0x8C1A, texture);
            glTexParameteri(0x8C1A, 0x2800, 0x2601);
            glTexParameteri(0x8C1A, 0x2801, 0x2703);
            glTexParameteri(0x8C1A, 0x2802, 0x812F);
            glTexParameteri(0x8C1A, 0x2803, 0x812F);
            glTexImage3D(0x8C1A, 0, 0x8C43, sizes[2], sizes[2], sizes[3], 0, 0x1908, 0x1401,
                File.ReadAllBytes(Path.Combine(inputs, "layers.bin")));
            glGenerateMipmap(0x8C1A);
        }
        float[] rects = ReadFloats(inputs, "rects.bin");
        float[] dimensions = ReadFloats(inputs, "dimensions.bin");
        foreach (var program in programs)
        {
            glUseProgram(program);
            glUniform1f(glGetUniformLocation(program, "uBldHasAtlas"), 1f);
            glUniform4fv(glGetUniformLocation(program, "uBldAtlasRects[0]"), rects.Length / 4, rects);
            if (sizes.Length == 4)
                glUniform3fv(glGetUniformLocation(program, "uBldAtlasDimensions[0]"), dimensions.Length / 3, dimensions);
            else
            {
                glUniform2fv(glGetUniformLocation(program, "uBldAtlasDimensions[0]"), dimensions.Length / 2, dimensions);
                float[] means = ReadFloats(inputs, "averages.bin");
                glUniform3fv(glGetUniformLocation(program, "uBldAtlasAverages[0]"), means.Length / 3, means);
            }
        }
        glActiveTexture(0x84C0);
    }

    static void FacadeMaps(string inputs, uint[] programs, bool packed, string filePrefix = "", int packedUnit = 7, bool roof = false)
    {
        string catalogue = Path.Combine(inputs, packed ? filePrefix + (roof ? "roof-tiles.txt" : "facade-packed.txt") : "facade-maps.txt");
        if (!File.Exists(catalogue)) return;
        var metadata = Array.ConvertAll(File.ReadAllText(catalogue).Split(' '), int.Parse);
        int side = metadata[0], layers = metadata[1];
        float anisotropy = 1;
        if (Marshal.PtrToStringAnsi(glGetString(0x1F03)).Contains("GL_EXT_texture_filter_anisotropic"))
        {
            glGetFloatv(0x84FF, out anisotropy);
            anisotropy = Math.Min(anisotropy, metadata[2]);
        }
        string[] files = packed ? new[] { filePrefix + (roof ? "roof-tiles.bin" : "facade-packed.bin") } : new[] { "facade-albedo.bin", "facade-response.bin" };
        string[] uniforms = packed ? new[] { roof ? "uBldRoofTileMap" : "uBldMaterialMap" } : new[] { "uBldMaterialAlbedo", "uBldMaterialResponse" };
        int firstUnit = packed ? packedUnit : 5;
        const uint arrayTexture = 0x8C1A;
        for (int i = 0; i < files.Length; i++)
        {
            byte[] pixels = File.ReadAllBytes(Path.Combine(inputs,files[i]));
            Check(pixels.Length == side * side * layers * 4, "Invalid facade texture array size");
            uint texture;
            glActiveTexture((uint)(0x84C0 + firstUnit + i));
            glGenTextures(1, out texture);
            glBindTexture(arrayTexture, texture);
            glTexParameteri(arrayTexture, 0x2800, 0x2601); // GL_LINEAR
            glTexParameteri(arrayTexture, 0x2801, 0x2703); // GL_LINEAR_MIPMAP_LINEAR
            glTexParameteri(arrayTexture, 0x2802, 0x2901); // GL_REPEAT
            glTexParameteri(arrayTexture, 0x2803, 0x2901);
            if (anisotropy > 1) glTexParameterf(arrayTexture, 0x84FE, anisotropy);
            glTexImage3D(arrayTexture, 0, i == 0 ? 0x8C43 : 0x8058, side, side, layers, 0, 0x1908, 0x1401, pixels);
            glGenerateMipmap(arrayTexture);
            foreach (var program in programs)
            {
                glUseProgram(program);
                glUniform1i(glGetUniformLocation(program, uniforms[i]), firstUnit+i);
            }
        }
        glActiveTexture(0x84C0);
        Check(glGetError() == 0, "Could not upload facade texture arrays");
        Console.WriteLine("Facade map arrays: " + files.Length + " of " + side + " square, " + layers + " layers, anisotropy " + anisotropy);
    }

    static void RoofPatina(string path, uint[] programs, int unit)
    {
        if (!File.Exists(path)) return;
        var patina = File.ReadAllBytes(path);
        var side = (int)Math.Sqrt(patina.Length / 2);
        Check(side * side * 2 == patina.Length, "Invalid roof patina size");
        uint texture;
        glActiveTexture((uint)(0x84C0 + unit));
        glGenTextures(1, out texture);
        glBindTexture(0x0DE1, texture);
        glTexParameteri(0x0DE1, 0x2800, 0x2601); // GL_LINEAR
        glTexParameteri(0x0DE1, 0x2801, 0x2703); // GL_LINEAR_MIPMAP_LINEAR
        glTexImage2D(0x0DE1, 0, 0x822B, side, side, 0, 0x8227, 0x1401, patina); // RG8
        glGenerateMipmap(0x0DE1);
        foreach (var program in programs)
        {
            glUseProgram(program);
            glUniform1i(glGetUniformLocation(program, "uBldRoofPatina"), unit);
        }
        glActiveTexture(0x84C0);
    }

    public static void Run(string angle, string inputs, string output, int width, int height)
    {
        Render(angle, inputs, output, width, height, false);
    }

    public static void RunPixels(string angle, string inputs, string output, int width, int height)
    {
        Render(angle, inputs, output, width, height, true);
    }

    static void Render(string angle, string inputs, string output, int width, int height, bool raw)
    {
        Check(SetDllDirectory(angle), "SetDllDirectory");
        var display = eglGetDisplay(IntPtr.Zero);
        int major, minor, count;
        IntPtr config;
        Check(eglInitialize(display, out major, out minor) != 0, "eglInitialize");
        try
        {
            Check(eglBindAPI(0x30A0) != 0, "eglBindAPI");
            Check(eglChooseConfig(display, new[] { 0x3033, 1, 0x3040, 0x40, 0x3024, 8, 0x3023, 8, 0x3022, 8, 0x3021, 8, 0x3025, 24, 0x3038 },
                out config, 1, out count) != 0 && count > 0, "eglChooseConfig");
            var surface = eglCreatePbufferSurface(display, config, new[] { 0x3057, width, 0x3056, height, 0x3038 });
            var context = eglCreateContext(display, config, IntPtr.Zero, new[] { 0x3098, 3, 0x3038 });
            Check(eglMakeCurrent(display, surface, surface, context) != 0, "eglMakeCurrent");
            Console.WriteLine(Marshal.PtrToStringAnsi(glGetString(0x1F01)));
            Framebuffer(width, height);
            glViewport(0, 0, width, height);
            glEnable(0x0B71); // Depth testing and the same back-face culling as opaque Three.js meshes.
            glEnable(0x0B44);
            var names = new List<string> { "flat", "facade", "glass" };
            foreach (var optional in new[] { "roof", "block", "compact", "compactroof", "scene" })
                if (File.Exists(Path.Combine(inputs, optional + ".vert"))) names.Add(optional);
            var baseNames = names.ToArray();
            if (File.Exists(Path.Combine(inputs, "paired-flat.vert")))
                foreach (string name in baseNames) names.Add("paired-" + name);
            if (File.Exists(Path.Combine(inputs, "third-flat.vert")))
                foreach (string name in baseNames) names.Add("third-" + name);
            var programs = names.ConvertAll(name => Program(Path.Combine(inputs, name))).ToArray();
            var layouts = File.ReadAllLines(Path.Combine(inputs, "layouts.txt"));
            var columns = Array.ConvertAll(layouts, line => line.Split(' '));
            uint profile;
            glGenTextures(1, out profile);
            glBindTexture(0x0DE1, profile);
            glTexParameteri(0x0DE1, 0x2800, 0x2600);
            glTexParameteri(0x0DE1, 0x2801, 0x2600);
            int profileWidth = int.Parse(File.ReadAllText(Path.Combine(inputs, "width.txt")));
            byte[] texels = File.ReadAllBytes(Path.Combine(inputs, "profile.bin"));
            glTexImage2D(0x0DE1, 0, 0x8814, profileWidth, texels.Length / (profileWidth * 16), 0, 0x1908, 0x1406, texels);
            foreach (var program in programs)
            {
                glUseProgram(program);
                glUniform1f(glGetUniformLocation(program, "uBldAA"), 1f);
                glUniform1i(glGetUniformLocation(program, "uBldAtlas"), 2);
                glUniform1i(glGetUniformLocation(program, "uBldCeramicLayers"), 3);
            }
            Atlas(inputs, programs);
            FacadeMaps(inputs, programs,false);
            FacadeMaps(inputs, programs,true);
            FacadeMaps(inputs, programs,true, "", 9, true);
            RoofPatina(Path.Combine(inputs, "roof-patina.bin"), programs, 4);
            if (File.Exists(Path.Combine(inputs, "paired-flat.vert")))
            {
                var candidatePrograms = new uint[baseNames.Length];
                Array.Copy(programs, baseNames.Length, candidatePrograms, 0, candidatePrograms.Length);
                FacadeMaps(inputs, candidatePrograms,true, "paired-", 8);
                FacadeMaps(inputs, candidatePrograms,true, "paired-", 10, true);
                RoofPatina(Path.Combine(inputs, "paired-roof-patina.bin"), candidatePrograms, 11);
            }
            if (File.Exists(Path.Combine(inputs, "middle-facade-packed.txt")))
            {
                var middlePrograms = new uint[baseNames.Length];
                Array.Copy(programs, baseNames.Length, middlePrograms, 0, middlePrograms.Length);
                FacadeMaps(inputs, middlePrograms,true, "middle-", 8);
            }
            var profileDraws = File.Exists(Path.Combine(inputs, "profile-draws.txt"));
            var paintReadback = File.Exists(Path.Combine(inputs, "paint-readback.txt"));
            var night = File.Exists(Path.Combine(inputs, "profile-night.txt"));
            foreach (string file in Directory.GetFiles(inputs, "*.triangles"))
            {
                string name = Path.GetFileName(file);
                string lightFile = Path.GetFileNameWithoutExtension(file) + ".sun.bin";
                float[] sun = File.Exists(Path.Combine(inputs, lightFile)) ? ReadFloats(inputs, lightFile) : null;
                string cameraFile = Path.GetFileNameWithoutExtension(file) + ".camera.bin";
                float[] angles = File.Exists(Path.Combine(inputs, cameraFile)) ? ReadFloats(inputs, cameraFile) : null;
                string seasonFile = Path.GetFileNameWithoutExtension(file) + ".season.bin";
                float[] season = File.Exists(Path.Combine(inputs, seasonFile)) ? ReadFloats(inputs, seasonFile) : null;
                foreach (var program in programs)
                {
                    glUseProgram(program);
                    if (season != null) glUniform1f(glGetUniformLocation(program, "uBldFacadeSeason"), season[0]);
                    if (sun != null) glUniform3fv(glGetUniformLocation(program, "uCaptureSun"), 1, sun);
                    if (angles != null) glUniform4fv(glGetUniformLocation(program, "uCaptureAngles"), 1, angles);
                    glUniform1f(glGetUniformLocation(program, "uNight"), night ? 1f : name.Contains("dusk") ? .7f : 0f);
                    if (paintReadback)
                    {
                        bool mask = name.Contains("-pane-mask-");
                        glUniform1f(glGetUniformLocation(program, "uCapturePaneMask"), mask ? 1f : 0f);
                        glUniform1f(glGetUniformLocation(program, "uBldAA"), mask ? 0f : 1f);
                    }
                }
                if ((profileDraws && name.Contains("-800-0-")) || (paintReadback && name.StartsWith("yellow-")))
                    Draw(file, programs, columns, 256);
                glClearColor(.73f, .81f, .85f, 1);
                glClear(0x4100);
                string splitPath = Path.Combine(inputs, Path.GetFileNameWithoutExtension(file) + ".split");
                string tripletPath = Path.Combine(inputs, Path.GetFileNameWithoutExtension(file) + ".variants");
                int[] variants = File.Exists(tripletPath) ?
                    Array.ConvertAll(File.ReadAllText(tripletPath).Split(' '), int.Parse) : null;
                int split = File.Exists(splitPath) ? int.Parse(File.ReadAllText(splitPath)) :
                    name == "baixa-noon-paired.triangles" ? int.Parse(File.ReadAllText(Path.Combine(inputs, "profile-frame.txt"))) : 0;
                if (split > 0 || variants != null) Console.WriteLine("Paired GPU frame " + Path.GetFileNameWithoutExtension(file));
                string repetition = Path.Combine(inputs, "profile-repeat.txt");
                int repeats = split > 0 && File.Exists(repetition) ? int.Parse(File.ReadAllText(repetition)) : 1;
                Draw(file, programs, columns, pairedSplit: split, profileRepeats: repeats, variants:variants);
                var pixels = new byte[width * height * 4];
                var pinned = GCHandle.Alloc(pixels, GCHandleType.Pinned);
                try { glReadPixels(0, 0, width, height, 0x1908, 0x1401, pinned.AddrOfPinnedObject()); }
                finally { pinned.Free(); }
                Check(glGetError() == 0, "OpenGL render or readback failed");
                Check(pixels[3] == 255 || paintReadback && pixels[3] != 0, "The framebuffer readback returned no opaque pixels");
                if (raw)
                {
                    File.WriteAllBytes(Path.Combine(output, Path.GetFileNameWithoutExtension(file) + ".rgba"), pixels);
                    continue;
                }
                int isolated = IsolatedPixels(pixels, width, height);
                string path = Path.Combine(output, Path.GetFileNameWithoutExtension(file) + ".png");
                using (var image = new Bitmap(width, height, PixelFormat.Format32bppArgb))
                {
                    var target = image.LockBits(new Rectangle(0, 0, width, height), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
                    for (int y = 0; y < height; y++)
                    {
                        int row = (height - 1 - y) * width * 4;
                        for (int x = row; x < row + width * 4; x += 4)
                        {
                            byte red = pixels[x]; pixels[x] = pixels[x + 2]; pixels[x + 2] = red;
                        }
                        Marshal.Copy(pixels, row, IntPtr.Add(target.Scan0, y * target.Stride), width * 4);
                    }
                    image.UnlockBits(target);
                    image.Save(path, ImageFormat.Png);
                }
                Console.WriteLine(Path.GetFileName(path) + " isolated red-channel outliers: " + isolated);
            }
        }
        finally { eglTerminate(display); }
    }
}
