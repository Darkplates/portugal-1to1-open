using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class CrowdCapture
{
    const uint ArrayBuffer = 0x8892, ElementBuffer = 0x8893, Float = 0x1406;
    const uint Texture2D = 0x0DE1, Framebuffer = 0x8D40, DepthAttachment = 0x8D00;
    const uint ColorBufferBit = 0x4000, DepthBufferBit = 0x0100;
    const int ShadowSize = 1024;
    const int OutputSize = 2560;
    static uint shadowBuffer, shadowMap, outputBuffer, vertexBuffer, indexBuffer, instanceBuffer, crowd, depth, floor;

    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool SetDllDirectory(string path);
    [DllImport("libEGL")] static extern IntPtr eglGetDisplay(IntPtr window);
    [DllImport("libEGL")] static extern IntPtr eglGetProcAddress(string name);
    [DllImport("libEGL")] static extern int eglInitialize(IntPtr display, out int major, out int minor);
    [DllImport("libEGL")] static extern int eglBindAPI(int api);
    [DllImport("libEGL")] static extern int eglChooseConfig(IntPtr display, int[] keys, out IntPtr config, int max, out int count);
    [DllImport("libEGL")] static extern IntPtr eglCreatePbufferSurface(IntPtr display, IntPtr config, int[] keys);
    [DllImport("libEGL")] static extern IntPtr eglCreateContext(IntPtr display, IntPtr config, IntPtr share, int[] keys);
    [DllImport("libEGL")] static extern int eglMakeCurrent(IntPtr display, IntPtr draw, IntPtr read, IntPtr context);
    [DllImport("libEGL")] static extern int eglDestroyContext(IntPtr display, IntPtr context);
    [DllImport("libEGL")] static extern int eglDestroySurface(IntPtr display, IntPtr surface);
    [DllImport("libEGL")] static extern int eglTerminate(IntPtr display);
    [DllImport("libGLESv2")] static extern IntPtr glGetString(int parameter);
    [DllImport("libGLESv2")] static extern void glGetIntegerv(int parameter, out int value);
    [DllImport("libGLESv2")] static extern void glFinish();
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
    [DllImport("libGLESv2")] static extern void glScissor(int x, int y, int width, int height);
    [DllImport("libGLESv2")] static extern void glEnable(uint capability);
    [DllImport("libGLESv2")] static extern void glDisable(uint capability);
    [DllImport("libGLESv2")] static extern void glDrawArrays(uint mode, int first, int count);
    [DllImport("libGLESv2")] static extern void glDrawElementsInstanced(uint mode, int count, uint type, IntPtr indices, int instances);
    [DllImport("libGLESv2")] static extern void glReadPixels(int x, int y, int w, int h, uint format, uint type, IntPtr output);
    [DllImport("libGLESv2")] static extern void glClearColor(float r, float g, float b, float a);
    [DllImport("libGLESv2")] static extern void glClear(uint mask);
    [DllImport("libGLESv2")] static extern void glGenTextures(int count, out uint texture);
    [DllImport("libGLESv2")] static extern void glBindTexture(uint target, uint texture);
    [DllImport("libGLESv2")] static extern void glTexParameteri(uint target, uint key, int value);
    [DllImport("libGLESv2")] static extern void glTexImage2D(uint target, int level, int internalFormat, int w, int h, int border, uint format, uint type, IntPtr pixels);
    [DllImport("libGLESv2")] static extern void glDrawBuffers(int n, uint[] buffers);
    [DllImport("libGLESv2")] static extern void glReadBuffer(uint buffer);
    [DllImport("libGLESv2")] static extern int glGetUniformLocation(uint program, string name);
    [DllImport("libGLESv2")] static extern void glUniform1i(int location, int value);
    [DllImport("libGLESv2")] static extern void glUniform1f(int location, float value);
    [DllImport("libGLESv2")] static extern void glUniform3fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glUniformMatrix4fv(int location, int count, byte transpose, float[] value);
    [DllImport("libGLESv2")] static extern void glGenBuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glGenVertexArrays(int count, out uint array);
    [DllImport("libGLESv2")] static extern void glBindVertexArray(uint array);
    [DllImport("libGLESv2")] static extern void glBindBuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern void glBufferData(uint target, IntPtr size, byte[] data, uint usage);
    [DllImport("libGLESv2")] static extern int glGetAttribLocation(uint program, string name);
    [DllImport("libGLESv2")] static extern void glEnableVertexAttribArray(uint index);
    [DllImport("libGLESv2")] static extern void glDisableVertexAttribArray(uint index);
    [DllImport("libGLESv2")] static extern void glVertexAttribPointer(uint index, int size, uint type, byte normalized, int stride, IntPtr offset);
    [DllImport("libGLESv2")] static extern void glVertexAttribDivisor(uint index, uint divisor);
    [DllImport("libGLESv2")] static extern uint glGetError();
    [DllImport("libGLESv2")] static extern void glGenFramebuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glBindFramebuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern uint glCheckFramebufferStatus(uint target);
    [DllImport("libGLESv2")] static extern void glFramebufferTexture2D(uint target, uint attachment, uint textarget, uint texture, int level);
    [DllImport("libGLESv2")] static extern void glGenRenderbuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glBindRenderbuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern void glRenderbufferStorage(uint target, uint format, int width, int height);
    [DllImport("libGLESv2")] static extern void glFramebufferRenderbuffer(uint target, uint attachment, uint renderTarget, uint buffer);

    static void Check(bool success, string message)
    {
        if (!success) throw new InvalidOperationException(message);
    }

    static uint Compile(string file, uint type)
    {
        uint shader = glCreateShader(type);
        glShaderSource(shader, 1, new[] { File.ReadAllText(file) }, null);
        glCompileShader(shader);
        int status, length;
        glGetShaderiv(shader, 0x8B81, out status);
        var log = new StringBuilder(16000);
        glGetShaderInfoLog(shader, log.Capacity, out length, log);
        Check(status != 0, Path.GetFileName(file) + ": " + log);
        return shader;
    }

    static uint Program(string prefix)
    {
        uint program = glCreateProgram();
        glAttachShader(program, Compile(prefix + ".vert", 0x8B31));
        glAttachShader(program, Compile(prefix + ".frag", 0x8B30));
        glLinkProgram(program);
        int status, length;
        glGetProgramiv(program, 0x8B82, out status);
        var log = new StringBuilder(16000);
        glGetProgramInfoLog(program, log.Capacity, out length, log);
        Check(status != 0, Path.GetFileName(prefix) + ": " + log);
        return program;
    }

    static void PrepareShadows()
    {
        glGenTextures(1, out shadowMap);
        glBindTexture(Texture2D, shadowMap);
        glTexImage2D(Texture2D, 0, 0x81A6, ShadowSize, ShadowSize, 0, 0x1902, 0x1405, IntPtr.Zero);
        glTexParameteri(Texture2D, 0x2801, 0x2600);
        glTexParameteri(Texture2D, 0x2800, 0x2600);
        glTexParameteri(Texture2D, 0x2802, 0x812F);
        glTexParameteri(Texture2D, 0x2803, 0x812F);
        glBindTexture(Texture2D, 0);
        glGenFramebuffers(1, out shadowBuffer);
        glBindFramebuffer(Framebuffer, shadowBuffer);
        glFramebufferTexture2D(Framebuffer, DepthAttachment, Texture2D, shadowMap, 0);
        glDrawBuffers(1, new uint[] { 0 });
        glReadBuffer(0);
        Check(glCheckFramebufferStatus(Framebuffer) == 0x8CD5, "Incomplete shadow framebuffer");
    }

    static void PrepareOutput()
    {
        uint color, depthTexture;
        const uint renderTarget = 0x8D41;
        glGenFramebuffers(1, out outputBuffer);
        glBindFramebuffer(Framebuffer, outputBuffer);
        glGenRenderbuffers(1, out color);
        glBindRenderbuffer(renderTarget, color);
        glRenderbufferStorage(renderTarget, 0x8058, OutputSize, OutputSize);
        glFramebufferRenderbuffer(Framebuffer, 0x8CE0, renderTarget, color);
        glGenRenderbuffers(1, out depthTexture);
        glBindRenderbuffer(renderTarget, depthTexture);
        glRenderbufferStorage(renderTarget, 0x81A6, OutputSize, OutputSize);
        glFramebufferRenderbuffer(Framebuffer, DepthAttachment, renderTarget, depthTexture);
        Check(glCheckFramebufferStatus(Framebuffer) == 0x8CD5, "Incomplete output framebuffer");
    }

    static void Upload(uint target, uint name, byte[] bytes)
    {
        glBindBuffer(target, name);
        glBufferData(target, new IntPtr(bytes.Length), bytes, 0x88E0);
    }

    static void Attribute(int location, int size, int stride, int offset, uint divisor)
    {
        if (location < 0) return;
        glEnableVertexAttribArray((uint)location);
        glVertexAttribPointer((uint)location, size, Float, 0, stride * 4, new IntPtr(offset * 4));
        glVertexAttribDivisor((uint)location, divisor);
    }

    static void Attribute(uint program, string name, int size, int stride, int offset, uint divisor)
    {
        Attribute(glGetAttribLocation(program, name), size, stride, offset, divisor);
    }

    sealed class Batch
    {
        public byte[] Vertices, Indices, Instances;
        public int Count, IndexCount;
        public bool Cast, ShadowOnly;

        public Batch(BinaryReader read)
        {
            int vertexFloats = read.ReadInt32();
            IndexCount = read.ReadInt32();
            Count = read.ReadInt32();
            int flags = read.ReadInt32();
            Cast = (flags & 1) != 0;
            ShadowOnly = (flags & 2) != 0;
            Vertices = read.ReadBytes(vertexFloats * 4);
            Indices = read.ReadBytes(IndexCount * 2);
            Instances = read.ReadBytes(Count * 38 * 4);
            Check(Instances.Length == Count * 38 * 4, "Truncated crowd instance data");
        }

        public void Draw(uint program)
        {
            Prepare(program, vertexBuffer, instanceBuffer, indexBuffer, true);
            Draw();
        }

        public void Prepare(uint program, uint vertices, uint instances, uint indices, bool upload)
        {
            for (uint slot = 0; slot < 16; slot++) glDisableVertexAttribArray(slot);
            if (upload) Upload(ArrayBuffer, vertices, Vertices);
            else glBindBuffer(ArrayBuffer, vertices);
            Attribute(program, "position", 3, 13, 0, 0);
            Attribute(program, "normal", 3, 13, 3, 0);
            Attribute(program, "color", 3, 13, 6, 0);
            Attribute(program, "lifePartData", 4, 13, 9, 0);
            if (upload) Upload(ArrayBuffer, instances, Instances);
            else glBindBuffer(ArrayBuffer, instances);
            int matrix = glGetAttribLocation(program, "instanceMatrix");
            Check(matrix >= 0, "Missing instance matrix");
            for (int col = 0; col < 4; col++) Attribute(matrix + col, 4, 38, col * 4, 1);
            Attribute(program, "instanceColor", 3, 38, 16, 1);
            Attribute(program, "lifeSkin", 3, 38, 19, 1);
            Attribute(program, "lifeWalk", 3, 38, 22, 1);
            Attribute(program, "lifeLook", 4, 38, 25, 1);
            Attribute(program, "lifeFeet", 4, 38, 29, 1);
            Attribute(program, "lifeRain", 4, 38, 33, 1);
            if (upload) Upload(ElementBuffer, indices, Indices);
            else glBindBuffer(ElementBuffer, indices);
        }

        public void Draw()
        {
            glDrawElementsInstanced(4, IndexCount, 0x1403, IntPtr.Zero, Count);
        }
    }

    static float[] Floats(BinaryReader read, int count)
    {
        var values = new float[count];
        for (int i = 0; i < values.Length; i++) values[i] = read.ReadSingle();
        return values;
    }

    static void Uniforms(uint program, float[] eye, float[] identity, float[] light, float[] sun, bool showsShadow)
    {
        glUseProgram(program);
        glUniformMatrix4fv(glGetUniformLocation(program, "projectionMatrix"), 1, 0, eye);
        glUniformMatrix4fv(glGetUniformLocation(program, "modelViewMatrix"), 1, 0, identity);
        glUniformMatrix4fv(glGetUniformLocation(program, "modelMatrix"), 1, 0, identity);
        glUniformMatrix4fv(glGetUniformLocation(program, "fixtureLightMatrix"), 1, 0, light);
        glUniform3fv(glGetUniformLocation(program, "fixtureSun"), 1, sun);
        glUniform1i(glGetUniformLocation(program, "fixtureShadow"), 0);
        glUniform1i(glGetUniformLocation(program, "fixtureShadows"), showsShadow ? 1 : 0);
        glUniform1f(glGetUniformLocation(program, "lifeCrowdTime"), 1.4f);
        glUniform1f(glGetUniformLocation(program, "lifeUmbrellaOpen"), 1f);
    }

    static void Capture(string prefix)
    {
        using (var read = new BinaryReader(File.OpenRead(prefix + ".bin")))
        {
            int width = read.ReadInt32(), height = read.ReadInt32(), views = read.ReadInt32();
            var identity = Floats(read, 16);
            var light = Floats(read, 16);
            var sun = Floats(read, 3);
            for (int i = 0; i < views; i++)
            {
                int x = read.ReadInt32(), y = read.ReadInt32(), w = read.ReadInt32(), h = read.ReadInt32();
                int flags = read.ReadInt32();
                bool shadows = (flags & 1) != 0, silhouette = (flags & 2) != 0;
                var batches = new Batch[read.ReadInt32()];
                var eye = Floats(read, 16);
                for (int j = 0; j < batches.Length; j++) batches[j] = new Batch(read);
                glDisable(0x0C11); // scissor
                if (shadows)
                {
                    glBindTexture(Texture2D, 0);
                    glBindFramebuffer(Framebuffer, shadowBuffer);
                    glViewport(0, 0, ShadowSize, ShadowSize);
                    glClear(DepthBufferBit);
                    Uniforms(depth, light, identity, light, sun, false);
                    glEnable(0x0B44); // backface culling
                    foreach (var batch in batches) if (batch.Cast) batch.Draw(depth);
                }
                glBindFramebuffer(Framebuffer, outputBuffer);
                glViewport(x, y, w, h);
                glEnable(0x0C11);
                glScissor(x, y, w, h);
                if (silhouette) glClearColor(0, 0, 0, 0);
                else glClearColor(.34f, .40f, .44f, 1f);
                glClear(ColorBufferBit | DepthBufferBit);
                glBindTexture(Texture2D, shadowMap);
                glDisable(0x0B44);
                for (uint slot = 0; slot < 16; slot++) glDisableVertexAttribArray(slot);
                Uniforms(floor, eye, identity, light, sun, shadows);
                if (!silhouette) glDrawArrays(5, 0, 4);
                glEnable(0x0B44);
                Uniforms(crowd, eye, identity, light, sun, shadows);
                foreach (var batch in batches) if (!batch.ShadowOnly) batch.Draw(crowd);
            }
            var pixels = new byte[width * height * 4];
            var pinned = GCHandle.Alloc(pixels, GCHandleType.Pinned);
            try { glReadPixels(0, 0, width, height, 0x1908, 0x1401, pinned.AddrOfPinnedObject()); }
            finally { pinned.Free(); }
            uint error = glGetError();
            Check(error == 0, "GL error 0x" + error.ToString("X"));
            File.WriteAllBytes(prefix + ".rgba", pixels);
            Console.WriteLine(Path.GetFileName(prefix) + ": " + views + " views");
        }
    }

    delegate void QueryIds(int count, [In, Out] uint[] ids);
    delegate void BeginQuery(uint target, uint id);
    delegate void EndQuery(uint target);
    delegate void QueryResult(uint id, uint parameter, out ulong value);

    static T Extension<T>(string name) where T : class
    {
        return (T)(object)Marshal.GetDelegateForFunctionPointer(eglGetProcAddress(name), typeof(T));
    }

    static void Profile(string prefix)
    {
        const uint elapsed = 0x88BF;
        const int n = 120;
        if (!Marshal.PtrToStringAnsi(glGetString(0x1F03)).Contains("GL_EXT_disjoint_timer_query"))
        {
            Console.WriteLine("Crowd GPU timestamps are unavailable on this ANGLE backend");
            return;
        }
        using (var read = new BinaryReader(File.OpenRead(prefix + ".bin")))
        {
            int width = read.ReadInt32(), height = read.ReadInt32();
            Check(read.ReadInt32() == 1, "GPU fixture requires one view");
            var identity = Floats(read, 16);
            var light = Floats(read, 16);
            var sun = Floats(read, 3);
            for (int i = 0; i < 5; i++) read.ReadInt32();
            var batches = new Batch[read.ReadInt32()];
            var mainArrays = new uint[batches.Length];
            var shadowArrays = new uint[batches.Length];
            var eye = Floats(read, 16);
            for (int i = 0; i < batches.Length; i++)
            {
                var batch = batches[i] = new Batch(read);
                uint vbo, ibo, instances;
                glGenBuffers(1, out vbo);
                glGenBuffers(1, out ibo);
                glGenBuffers(1, out instances);
                glGenVertexArrays(1, out mainArrays[i]);
                glBindVertexArray(mainArrays[i]);
                batch.Prepare(crowd, vbo, instances, ibo, true);
                if (!batch.Cast) continue;
                glGenVertexArrays(1, out shadowArrays[i]);
                glBindVertexArray(shadowArrays[i]);
                batch.Prepare(depth, vbo, instances, ibo, false);
            }
            Uniforms(depth, light, identity, light, sun, false);
            Uniforms(crowd, eye, identity, light, sun, true);
            glDisable(0x0C11); // scissor
            glEnable(0x0B44); // backface culling
            Action draw = () =>
            {
                glBindTexture(Texture2D, 0);
                glBindFramebuffer(Framebuffer, shadowBuffer);
                glViewport(0, 0, ShadowSize, ShadowSize);
                glUseProgram(depth);
                for (int cascade = 0; cascade < 3; cascade++)
                {
                    glClear(DepthBufferBit);
                    for (int i = 0; i < batches.Length; i++) if (batches[i].Cast)
                    {
                        glBindVertexArray(shadowArrays[i]);
                        batches[i].Draw();
                    }
                }
                glBindFramebuffer(Framebuffer, outputBuffer);
                glViewport(0, 0, width, height);
                glClear(ColorBufferBit | DepthBufferBit);
                glBindTexture(Texture2D, shadowMap);
                glUseProgram(crowd);
                for (int i = 0; i < batches.Length; i++)
                {
                    if (batches[i].ShadowOnly) continue;
                    glBindVertexArray(mainArrays[i]);
                    batches[i].Draw();
                }
            };
            for (int i = 0; i < 30; i++) draw();
            glFinish();
            int disjoint;
            glGetIntegerv(0x8FBB, out disjoint);
            var create = Extension<QueryIds>("glGenQueriesEXT");
            var delete = Extension<QueryIds>("glDeleteQueriesEXT");
            var begin = Extension<BeginQuery>("glBeginQueryEXT");
            var end = Extension<EndQuery>("glEndQueryEXT");
            var readQuery = Extension<QueryResult>("glGetQueryObjectui64vEXT");
            var queries = new uint[n];
            var samples = new double[n];
            create(n, queries);
            try
            {
                for (int i = 0; i < n; i++)
                {
                    begin(elapsed, queries[i]);
                    draw();
                    end(elapsed);
                }
                for (int i = 0; i < n; i++)
                {
                    ulong ns;
                    readQuery(queries[i], 0x8866, out ns);
                    samples[i] = ns / 1000000.0;
                }
                glGetIntegerv(0x8FBB, out disjoint);
                Check(disjoint == 0 && glGetError() == 0, "Invalid ANGLE GPU timer sample");
            }
            finally { delete(n, queries); }
            Array.Sort(samples);
            Console.WriteLine("{0}: {1} GPU queries, median {2:F3} ms, p95 {3:F3} ms (main + three shadow passes)",
                Path.GetFileName(prefix), n, (samples[n / 2 - 1] + samples[n / 2]) * .5, samples[(int)Math.Ceiling(.95 * n) - 1]);
        }
    }

    public static void Run(string angle, string directory, string[] sheets)
    {
        Check(SetDllDirectory(angle), "Cannot locate ANGLE libraries");
        var display = eglGetDisplay(IntPtr.Zero);
        int major, minor, count;
        Check(eglInitialize(display, out major, out minor) != 0 && eglBindAPI(0x30A0) != 0, "EGL initialisation failed");
        IntPtr config;
        Check(eglChooseConfig(display, new[] { 0x3033, 1, 0x3040, 64, 0x3024, 8, 0x3023, 8,
            0x3022, 8, 0x3021, 8, 0x3025, 24, 0x3038 }, out config, 1, out count) != 0 && count == 1, "No EGL config");
        var surface = eglCreatePbufferSurface(display, config, new[] { 0x3057, 1200, 0x3056, 1200, 0x3038 });
        var context = eglCreateContext(display, config, IntPtr.Zero, new[] { 0x3098, 3, 0x3038 });
        try
        {
            Check(eglMakeCurrent(display, surface, surface, context) != 0, "No current EGL context");
            Console.WriteLine(Marshal.PtrToStringAnsi(glGetString(0x1F01)));
            glEnable(0x0B71); // depth testing
            crowd = Program(Path.Combine(directory, "crowd"));
            depth = Program(Path.Combine(directory, "depth"));
            floor = Program(Path.Combine(directory, "floor"));
            glGenBuffers(1, out vertexBuffer);
            glGenBuffers(1, out indexBuffer);
            glGenBuffers(1, out instanceBuffer);
            PrepareShadows();
            PrepareOutput();
            foreach (string sheet in sheets)
            {
                string path = Path.Combine(directory, sheet);
                if (sheet.StartsWith("gpu-profile", StringComparison.Ordinal)) Profile(path);
                else Capture(path);
            }
        }
        finally
        {
            eglMakeCurrent(display, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
            eglDestroyContext(display, context);
            eglDestroySurface(display, surface);
            eglTerminate(display);
            SetDllDirectory(null);
        }
    }
}
