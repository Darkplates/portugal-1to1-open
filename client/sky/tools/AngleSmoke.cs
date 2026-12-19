using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static partial class SkyAngleSmoke
{
    [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool SetDllDirectory(string path);
    [DllImport("libEGL")] static extern IntPtr eglGetDisplay(IntPtr window);
    [DllImport("libEGL")] static extern int eglInitialize(IntPtr display, out int major, out int minor);
    [DllImport("libEGL")] static extern int eglBindAPI(int api);
    [DllImport("libEGL")] static extern int eglChooseConfig(IntPtr display, int[] attributes, out IntPtr config, int max, out int count);
    [DllImport("libEGL")] static extern IntPtr eglCreatePbufferSurface(IntPtr display, IntPtr config, int[] attributes);
    [DllImport("libEGL")] static extern IntPtr eglCreateContext(IntPtr display, IntPtr config, IntPtr share, int[] attributes);
    [DllImport("libEGL")] static extern int eglMakeCurrent(IntPtr display, IntPtr draw, IntPtr read, IntPtr context);
    [DllImport("libEGL")] static extern int eglGetError();
    [DllImport("libEGL")] static extern IntPtr eglGetProcAddress(string name);
    [DllImport("libEGL")] static extern int eglTerminate(IntPtr display);
    [DllImport("libGLESv2")] static extern IntPtr glGetString(int parameter);
    [DllImport("libGLESv2")] static extern uint glCreateShader(uint type);
    [DllImport("libGLESv2")] static extern void glShaderSource(uint shader, int count, [MarshalAs(UnmanagedType.LPArray, ArraySubType=UnmanagedType.LPStr)] string[] sources, int[] length);
    [DllImport("libGLESv2")] static extern void glCompileShader(uint shader);
    [DllImport("libGLESv2")] static extern void glGetShaderiv(uint shader, uint key, out int status);
    [DllImport("libGLESv2")] static extern void glGetShaderInfoLog(uint shader, int max, out int length, StringBuilder log);
    [DllImport("libGLESv2")] static extern uint glCreateProgram();
    [DllImport("libGLESv2")] static extern void glAttachShader(uint program, uint shader);
    [DllImport("libGLESv2")] static extern void glLinkProgram(uint program);
    [DllImport("libGLESv2")] static extern void glGetProgramiv(uint program, uint key, out int status);
    [DllImport("libGLESv2")] static extern void glGetProgramInfoLog(uint program, int max, out int length, StringBuilder log);
    [DllImport("libGLESv2")] static extern void glDeleteProgram(uint program);
    [DllImport("libGLESv2")] static extern void glDeleteShader(uint shader);
    [DllImport("libGLESv2")] static extern void glUseProgram(uint program);
    [DllImport("libGLESv2")] static extern void glViewport(int x, int y, int width, int height);
    [DllImport("libGLESv2")] static extern void glDrawArrays(uint mode, int first, int count);
    [DllImport("libGLESv2")] static extern void glFinish();
    [DllImport("libGLESv2")] static extern uint glGetError();
    [DllImport("libGLESv2")] static extern void glGetIntegerv(uint parameter, out int value);
    [DllImport("libGLESv2")] static extern void glReadPixels(int x, int y, int width, int height, uint format, uint type, IntPtr output);
    [DllImport("libGLESv2")] static extern void glClearColor(float r, float g, float b, float a);
    [DllImport("libGLESv2")] static extern void glClear(uint mask);
    [DllImport("libGLESv2")] static extern void glGenTextures(int count, out uint texture);
    [DllImport("libGLESv2")] static extern void glBindTexture(uint target, uint texture);
    [DllImport("libGLESv2")] static extern void glActiveTexture(uint unit);
    [DllImport("libGLESv2")] static extern void glTexParameteri(uint target, uint key, int value);
    [DllImport("libGLESv2")] static extern void glGenerateMipmap(uint target);
    [DllImport("libGLESv2")] static extern void glTexImage2D(uint target, int level, int internalFormat, int w, int h, int border, uint format, uint type, byte[] pixels);
    [DllImport("libGLESv2")] static extern void glTexImage3D(uint target, int level, int internalFormat, int w, int h, int d, int border, uint format, uint type, byte[] pixels);
    [DllImport("libGLESv2")] static extern void glCopyTexSubImage2D(uint target, int level, int dx, int dy, int x, int y, int w, int h);
    [DllImport("libGLESv2")] static extern int glGetUniformLocation(uint program, string name);
    [DllImport("libGLESv2")] static extern void glUniform1i(int location, int value);
    [DllImport("libGLESv2")] static extern void glUniform1f(int location, float value);
    [DllImport("libGLESv2")] static extern void glUniform2f(int location, float x, float y);
    [DllImport("libGLESv2")] static extern void glUniform3f(int location, float x, float y, float z);
    [DllImport("libGLESv2")] static extern void glUniform4f(int location, float x, float y, float z, float w);
    [DllImport("libGLESv2")] static extern void glUniformMatrix4fv(int location, int count, int transpose, float[] values);
    [DllImport("libGLESv2")] static extern void glGenBuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glBindBuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern void glBufferData(uint target, IntPtr size, float[] data, uint usage);
    [DllImport("libGLESv2")] static extern int glGetAttribLocation(uint program, string name);
    [DllImport("libGLESv2")] static extern void glEnableVertexAttribArray(uint index);
    [DllImport("libGLESv2")] static extern void glVertexAttribPointer(uint index, int size, uint type, byte normalized, int stride, IntPtr offset);
    [DllImport("libGLESv2")] static extern void glGenFramebuffers(int count, out uint framebuffer);
    [DllImport("libGLESv2")] static extern void glBindFramebuffer(uint target, uint framebuffer);
    [DllImport("libGLESv2")] static extern void glFramebufferTexture2D(uint target, uint attachment, uint textarget, uint texture, int level);
    [DllImport("libGLESv2")] static extern uint glCheckFramebufferStatus(uint target);

    static void Check(bool success, string operation)
    {
        if (!success) throw new InvalidOperationException(operation + ": EGL error " + eglGetError().ToString("X"));
    }

    static uint Compile(string path, uint type)
    {
        var source = File.ReadAllText(path);
        uint shader = glCreateShader(type);
        glShaderSource(shader, 1, new[] { source }, null);
        glCompileShader(shader);
        int compiled;
        glGetShaderiv(shader, 0x8B81, out compiled);
        if (compiled == 0)
        {
            var log = new StringBuilder(16000);
            int length;
            glGetShaderInfoLog(shader, log.Capacity, out length, log);
            throw new InvalidOperationException(Path.GetFileName(path) + ": " + log);
        }
        return shader;
    }

    static void CheckGl(string operation)
    {
        uint error = glGetError();
        if (error != 0) throw new InvalidOperationException(operation + ": GL error " + error.ToString("X"));
    }

    static void ConfigureTexture(uint target, int addressing)
    {
        glTexParameteri(target, 0x2800, 0x2601); // GL_TEXTURE_MAG_FILTER, GL_LINEAR
        glTexParameteri(target, 0x2801, 0x2601);
        glTexParameteri(target, 0x2802, addressing); // GL_TEXTURE_WRAP_S / T
        glTexParameteri(target, 0x2803, addressing);
        if (target == 0x806F) glTexParameteri(target, 0x8072, addressing);
    }

    static void Pixel(int x, int y, byte[] output)
    {
        var buffer = GCHandle.Alloc(output, GCHandleType.Pinned);
        try { glReadPixels(x, y, 1, 1, 0x1908, 0x1401, buffer.AddrOfPinnedObject()); }
        finally { buffer.Free(); }
    }

    static void FullscreenProgram(uint program)
    {
        glUseProgram(program);
        int position = glGetAttribLocation(program, "position"), uv = glGetAttribLocation(program, "uv");
        glEnableVertexAttribArray((uint)position);
        glVertexAttribPointer((uint)position, 3, 0x1406, 0, 20, IntPtr.Zero);
        if (uv >= 0)
        {
            glEnableVertexAttribArray((uint)uv);
            glVertexAttribPointer((uint)uv, 2, 0x1406, 0, 20, new IntPtr(12));
        }
    }

    static uint Texture2D(int slot, int width, int height, byte[] data, bool copy = false)
    {
        uint texture;
        const uint target = 0x0DE1, rgba = 0x1908, unsignedByte = 0x1401;
        glActiveTexture((uint)(0x84C0 + slot));
        glGenTextures(1, out texture);
        glBindTexture(target, texture);
        ConfigureTexture(target, data == null ? 0x812F : 0x2901);
        glTexImage2D(target, 0, 0x8058, width, height, 0, rgba, unsignedByte, data);
        if (copy) glCopyTexSubImage2D(target, 0, 0, 0, 0, 0, width, height);
        return texture;
    }

    static uint FloatTexture(int slot, int width, int height, bool copy = false, bool fullPrecision = false)
    {
        const uint target = 0x0DE1, rgba = 0x1908, floatingPoint = 0x1406;
        uint texture;
        glActiveTexture((uint)(0x84C0 + slot));
        glGenTextures(1, out texture);
        glBindTexture(target, texture);
        ConfigureTexture(target, 0x812F);
        glTexImage2D(target, 0, fullPrecision ? 0x8814 : 0x881A, width, height, 0, rgba, floatingPoint, null);
        if (copy) glCopyTexSubImage2D(target, 0, 0, 0, 0, 0, width, height);
        return texture;
    }

    static void NoiseMipmaps(bool enabled, bool generate = false)
    {
        for (int slot = 1; slot <= 3; slot++)
        {
            uint target = slot == 3 ? 0x0DE1u : 0x806Fu;
            glActiveTexture((uint)(0x84C0 + slot));
            if (generate) glGenerateMipmap(target);
            glTexParameteri(target, 0x2801, enabled ? 0x2703 : 0x2601); // GL_LINEAR_MIPMAP_LINEAR / GL_LINEAR
        }
        CheckGl("Cloud noise mipmaps");
    }

    delegate void GenQueries(int count, [Out] uint[] ids);
    delegate void DeleteQueries(int count, uint[] ids);
    delegate void BeginQuery(uint target, uint id);
    delegate void EndQuery(uint target);
    delegate void QueryResult(uint id, uint parameter, out ulong value);

    static T Extension<T>(string name) where T : class
    {
        return (T)(object)Marshal.GetDelegateForFunctionPointer(eglGetProcAddress(name), typeof(T));
    }

    static void TimeHorizonDraws(string pass, int width, int height, Action<int> beforeDraw = null,
        Action draw = null)
    {
        const int n = 60;
        if (!Marshal.PtrToStringAnsi(glGetString(0x1F03)).Contains("GL_EXT_disjoint_timer_query"))
        {
            PrintDraws(pass, width, height, TimeDraws(width, height, n, beforeDraw, draw));
            return;
        }
        const uint elapsed = 0x88BF;
        var generate = Extension<GenQueries>("glGenQueriesEXT");
        var delete = Extension<DeleteQueries>("glDeleteQueriesEXT");
        var begin = Extension<BeginQuery>("glBeginQueryEXT");
        var end = Extension<EndQuery>("glEndQueryEXT");
        var result = Extension<QueryResult>("glGetQueryObjectui64vEXT");
        var ids = new uint[n];
        var samples = new double[n];
        glViewport(0, 0, width, height);
        if (draw == null) draw = () => glDrawArrays(4, 0, 3);
        for (int i = 0; i < 10; i++) draw();
        glFinish();
        int disjoint;
        glGetIntegerv(0x8FBB, out disjoint);
        generate(n, ids);
        try
        {
            for (int i = 0; i < n; i++)
            {
                if (beforeDraw != null) beforeDraw(i);
                begin(elapsed, ids[i]);
                draw();
                end(elapsed);
            }
            for (int i = 0; i < n; i++)
            {
                ulong nanoseconds;
                result(ids[i], 0x8866, out nanoseconds);
                samples[i] = nanoseconds / 1000000.0;
            }
            glGetIntegerv(0x8FBB, out disjoint);
        }
        finally { delete(n, ids); }
        CheckGl("GPU time query");
        if (disjoint != 0)
        {
            Console.WriteLine(pass + ": disjoint GPU timestamps");
            PrintDraws(pass, width, height, TimeDraws(width, height, n, beforeDraw, draw));
            return;
        }
        Array.Sort(samples);
        Console.WriteLine("{0} {1}x{2}: {3} GPU queries, median {4:F3} ms, p95 {5:F3} ms", pass, width, height, n,
            (samples[n / 2 - 1] + samples[n / 2]) * 0.5, samples[(int)Math.Ceiling(0.95 * n) - 1]);
    }

    static void SetFloats(uint program, string name, float[] value)
    {
        int at = glGetUniformLocation(program, name);
        if (at < 0) return;
        switch (value.Length)
        {
            case 1: glUniform1f(at, value[0]); break;
            case 2: glUniform2f(at, value[0], value[1]); break;
            case 3: glUniform3f(at, value[0], value[1], value[2]); break;
            case 4: glUniform4f(at, value[0], value[1], value[2], value[3]); break;
            case 16: glUniformMatrix4fv(at, 1, 0, value); break;
            default: throw new InvalidOperationException("Invalid uniform size for " + name);
        }
    }

    static void Attach(uint texture)
    {
        glFramebufferTexture2D(0x8D40, 0x8CE0, 0x0DE1, texture, 0);
        if (glCheckFramebufferStatus(0x8D40) != 0x8CD5) throw new InvalidOperationException("Incomplete framebuffer");
    }

    static void SaveFloatPixels(string path, int width, int height, int startY = 0, bool append = false)
    {
        var samples = new byte[width * height * 16];
        var pixels = GCHandle.Alloc(samples, GCHandleType.Pinned);
        try { glReadPixels(0, startY, width, height, 0x1908, 0x1406, pixels.AddrOfPinnedObject()); }
        finally { pixels.Free(); }
        CheckGl("Float pixel readback");
        using (var stream = new FileStream(path, append ? FileMode.Append : FileMode.Create))
            stream.Write(samples, 0, samples.Length);
    }

    static void ProfileHorizon(Dictionary<string, uint> programs, string sources, int siteCount, bool stipple = false)
    {
        const int width = 1280, height = 720, cloudWidth = width / 4, cloudHeight = height / 4;
        uint scene = FloatTexture(7, width, height);
        uint timing = Texture2D(10, width, height, null);
        uint capture = FloatTexture(11, width, height, false, true);
        uint framebuffer, triangle;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60), new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        Texture3D(1, 40, File.ReadAllBytes(Path.Combine(sources, "shape.rgba")));
        Texture3D(2, 28, File.ReadAllBytes(Path.Combine(sources, "detail.rgba")));
        Texture2D(3, 128, 128, File.ReadAllBytes(Path.Combine(sources, "weather.rgba")));
        NoiseMipmaps(true, true);
        var slots = new Dictionary<string, int> {
            { "tTransmittance", 0 }, { "skyShapeNoise", 1 }, { "skyDetailNoise", 2 },
            { "skyCumulusShape", 1 }, { "skyCumulusDetail", 2 },
            { "skyWeatherMap", 3 }, { "tSkyMulti", 4 }, { "skyHistory", 5 },
            { "tAerialPerspective", 6 }, { "tSkyView", 8 }, { "skyCloudBuffer", 9 }
        };
        for (int site = 0; site < siteCount; site++)
        {
            var uniforms = new Dictionary<string, float[]>();
            foreach (string line in File.ReadAllLines(Path.Combine(sources, (stipple ? "stipple-" : "horizon-") + site + ".txt")))
            {
                var tokens = line.Split(' ');
                var values = new float[tokens.Length - 1];
                for (int i = 1; i < tokens.Length; i++) values[i - 1] = float.Parse(tokens[i], CultureInfo.InvariantCulture);
                uniforms.Add(tokens[0], values);
            }
            Action<uint> setup = program => {
                FullscreenProgram(program);
                foreach (var binding in slots) glUniform1i(glGetUniformLocation(program, binding.Key), binding.Value);
                foreach (var uniform in uniforms) SetFloats(program, uniform.Key, uniform.Value);
            };
            foreach (string suffix in stipple ? new[] { "" } : new[] { "Before", "" })
            {
                NoiseMipmaps(suffix.Length == 0);
                Attach(scene);
                var passes = new[] {
                    new[] { "transmittance", "0", "256", "64" }, new[] { "multiscatter", "4", "32", "32" },
                    new[] { "skyView" + suffix, "8", "192", "108" }, new[] { "aerial" + suffix, "6", "256", "32" },
                    new[] { "clouds" + suffix, "9", cloudWidth.ToString(), cloudHeight.ToString() }
                };
                foreach (var pass in passes)
                {
                    if (stipple && pass[0] == "clouds") break;
                    uint program = programs[pass[0]];
                    setup(program);
                    glUniform1i(glGetUniformLocation(program, "skySteps"), 18);
                    glUniform1i(glGetUniformLocation(program, "skyLightSteps"), 3);
                    glUniform1f(glGetUniformLocation(program, "skyHistoryWeight"), 0);
                    glUniform1f(glGetUniformLocation(program, "skyInterleave"), 0);
                    int w = int.Parse(pass[2]), h = int.Parse(pass[3]);
                    glViewport(0, 0, w, h);
                    glDrawArrays(4, 0, 3);
                    FloatTexture(int.Parse(pass[1]), w, h, true);
                    CheckGl(pass[0] + " horizon fixture");
                    if (!stipple && site == 0 && (pass[0].StartsWith("skyView") || pass[0].StartsWith("aerial")))
                    {
                        Attach(timing);
                        TimeHorizonDraws(pass[0], w, h);
                        Attach(scene);
                    }
                    if (pass[0].StartsWith("clouds"))
                    {
                        SaveFloatPixels(Path.Combine(sources, pass[0] + "-" + site + ".bin"), w, h);
                        FloatTexture(5, w, h, true);
                        if (suffix.Length == 0)
                        {
                            NoiseMipmaps(false);
                            glDrawArrays(4, 0, 3);
                            SaveFloatPixels(Path.Combine(sources, "cloudsUnfiltered-" + site + ".bin"), w, h);
                            NoiseMipmaps(true);
                        }
                        glUniform1f(glGetUniformLocation(program, "skyHistoryWeight"), 0.83f);
                        int frame = glGetUniformLocation(program, "skyFrame");
                        Attach(timing);
                        TimeHorizonDraws("Site " + site + " " + pass[0], w, h, i => glUniform1f(frame, i));
                    }
                }
                if (stipple)
                {
                    ProfileStipple(programs, sources, setup, uniforms, timing, capture, width, height);
                    continue;
                }
                uint display = programs["display" + suffix];
                setup(display);
                int enabled = glGetUniformLocation(display, "skyCloudsEnabled");
                Attach(timing);
                glUniform1f(enabled, 1);
                TimeHorizonDraws("Site " + site + " display" + suffix, width, height);
                CheckGl("Horizon display timing");
                Attach(capture);
                foreach (string pass in new[] { "sky", "display" })
                {
                    glUniform1f(enabled, pass == "sky" ? 0 : 1);
                    glDrawArrays(4, 0, 3);
                    CheckGl("Horizon " + pass + " draw");
                    SaveFloatPixels(Path.Combine(sources, pass + suffix + "-" + site + ".bin"), width, height);
                }
            }
        }
    }

    static void ProfileStipple(Dictionary<string, uint> programs, string sources, Action<uint> setup,
        Dictionary<string, float[]> uniforms, uint timing, uint capture, int width, int height)
    {
        foreach (bool ultra in new[] { false, true })
        {
            string quality = ultra ? "ultra" : "high";
            int scale = ultra ? 2 : 4;
            int w = width / scale, h = height / scale;
            uint[] targets = { FloatTexture(5, w, h), FloatTexture(12, w, h) };
            uint program = programs["clouds"];
            var invalidProjection = new float[16];
            Action<uint> setupCloud = shader => {
                setup(shader);
                glUniform1i(glGetUniformLocation(shader, "skySteps"), ultra ? 26 : 18);
                glUniform1i(glGetUniformLocation(shader, "skyLightSteps"), ultra ? 4 : 3);
                glUniform1f(glGetUniformLocation(shader, "skyInterleave"), ultra ? 1 : 0);
            };
            Action<int, bool, string> draw = (frame, reproject, sample) => {
                setupCloud(program);
                glUniform1f(glGetUniformLocation(program, "skyHistoryWeight"), frame == 0 && reproject ? 0 : 0.83f);
                glUniform1f(glGetUniformLocation(program, "skyFrame"), frame);
                SetFloats(program, "skyPreviousViewProjection", reproject ? uniforms["skyPreviousViewProjection"] : invalidProjection);
                int read = frame % 2, write = 1 - read;
                glViewport(0, 0, w, h);
                glActiveTexture(0x84C0 + 5);
                glBindTexture(0x0DE1, targets[read]);
                Attach(targets[write]);
                glDrawArrays(4, 0, 3);
                if (sample == null) return;
                glActiveTexture(0x84C0 + 9); // skyCloudBuffer
                glBindTexture(0x0DE1, targets[write]);
                Attach(capture);
                glViewport(0, 0, width, height);
                foreach (string filter in new[] { "Bilinear", "Filtered" })
                {
                    uint probe = programs["stipple" + filter];
                    setup(probe);
                    glUniform1f(glGetUniformLocation(probe, "skyCloudsEnabled"), 1);
                    glDrawArrays(4, 0, 3);
                    SaveFloatPixels(Path.Combine(sources, "stipple-" + quality + "-" + sample + "-" + filter + ".bin"),
                        width, height / 3, 2 * height / 3);
                }
            };
            draw(0, true, "fresh");
            // Enable the sampling phase but reject all reprojected coordinates.
            draw(0, false, "unresolved0");
            draw(17, false, "unresolved17");
            for (int i = 0; i < 18; i++) draw(i, true, i >= 16 ? "warm" + (i - 16) : null);
            Attach(timing);
            foreach (string variant in new[] { "cloudsJitter", "clouds" })
            {
                uint shader = programs[variant];
                setupCloud(shader);
                glActiveTexture(0x84C0 + 5);
                glBindTexture(0x0DE1, targets[0]);
                glUniform1f(glGetUniformLocation(shader, "skyHistoryWeight"), 0.83f);
                int frame = glGetUniformLocation(shader, "skyFrame");
                TimeHorizonDraws("Monsanto " + quality + " " + variant, w, h, i => glUniform1f(frame, i));
            }
            foreach (string variant in new[] { "displayBilinear", "display" })
            {
                uint display = programs[variant];
                setup(display);
                glUniform1f(glGetUniformLocation(display, "skyCloudsEnabled"), 1);
                TimeHorizonDraws("Monsanto " + quality + " " + variant, width, height);
            }
        }
    }

    static void ProfileGalaxy(Dictionary<string, uint> programs, string sources, int siteCount)
    {
        const int lineWidth = 1024, width = 1280, height = 720;
        uint scene = FloatTexture(7, width, height);
        const int rows = 4;
        uint profile = FloatTexture(10, lineWidth, rows, false, true);
        uint framebuffer;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        uint triangle;
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60), new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        Texture3D(1, 40, File.ReadAllBytes(Path.Combine(sources, "shape.rgba")));
        Texture3D(2, 28, File.ReadAllBytes(Path.Combine(sources, "detail.rgba")));
        Texture2D(3, 128, 128, File.ReadAllBytes(Path.Combine(sources, "weather.rgba")));
        NoiseMipmaps(true, true);
        Texture2D(5, 1, 1, new byte[4]);

        var slots = new Dictionary<string, int> {
            { "tTransmittance", 0 }, { "skyShapeNoise", 1 }, { "skyDetailNoise", 2 },
            { "skyCumulusShape", 1 }, { "skyCumulusDetail", 2 },
            { "skyWeatherMap", 3 }, { "tSkyMulti", 4 }, { "skyHistory", 5 },
            { "tAerialPerspective", 6 }, { "tSkyView", 8 }, { "skyCloudBuffer", 9 }
        };
        for (int site = 0; site < siteCount; site++)
        {
            var uniforms = new Dictionary<string, float[]>();
            foreach (string line in File.ReadAllLines(Path.Combine(sources, "galaxy-" + site + ".txt")))
            {
                var tokens = line.Split(' ');
                var values = new float[tokens.Length - 1];
                for (int i = 1; i < tokens.Length; i++) values[i - 1] = float.Parse(tokens[i], CultureInfo.InvariantCulture);
                uniforms.Add(tokens[0], values);
            }
            Action<uint> setup = program => {
                FullscreenProgram(program);
                foreach (var binding in slots) glUniform1i(glGetUniformLocation(program, binding.Key), binding.Value);
                foreach (var uniform in uniforms) SetFloats(program, uniform.Key, uniform.Value);
            };
            Attach(scene);
            foreach (var pass in new[] {
                new[] { "transmittance", "0", "256", "64" }, new[] { "multiscatter", "4", "32", "32" },
                new[] { "skyView", "8", "192", "108" }, new[] { "aerial", "6", "256", "32" },
                new[] { "clouds", "9", "640", "360" }
            }) {
                uint program = programs[pass[0]];
                setup(program);
                glUniform1i(glGetUniformLocation(program, "skySteps"), 18);
                glUniform1i(glGetUniformLocation(program, "skyLightSteps"), 3);
                glUniform1f(glGetUniformLocation(program, "skyHistoryWeight"), 0);
                glUniform1f(glGetUniformLocation(program, "skyInterleave"), 0);
                int w = int.Parse(pass[2]), h = int.Parse(pass[3]);
                glViewport(0, 0, w, h);
                glDrawArrays(4, 0, 3);
                FloatTexture(int.Parse(pass[1]), w, h, true);
                CheckGl(pass[0] + " galaxy fixture");
            }
            if (site == 2)
            {
                Attach(Texture2D(11, width, height, null));
                foreach (string name in new[] { "displayWave9", "display" })
                {
                    setup(programs[name]);
                    PrintDraws(name + " Alqueva", width, height, TimeDraws(width, height, 20));
                }
            }
            Attach(profile);
            foreach (string name in new[] { "galaxyWave9", "galaxyProfile" })
            {
                setup(programs[name]);
                glViewport(0, 0, lineWidth, rows);
                glDrawArrays(4, 0, 3);
                SaveFloatPixels(Path.Combine(sources, name + "-" + site + ".bin"), lineWidth, rows);
            }
        }
    }

    static uint Texture3D(int slot, int size, byte[] data)
    {
        uint texture;
        const uint target = 0x806F;
        glActiveTexture((uint)(0x84C0 + slot));
        glGenTextures(1, out texture);
        glBindTexture(target, texture);
        ConfigureTexture(target, 0x2901);
        glTexImage3D(target, 0, 0x8058, size, size, size, 0, 0x1908, 0x1401, data);
        return texture;
    }

    static double[] TimeDraws(int width, int height, int n, Action<int> beforeDraw = null, Action draw = null)
    {
        glViewport(0, 0, width, height);
        if (draw == null) draw = () => glDrawArrays(4, 0, 3);
        for (int i = 0; i < 4; i++) draw();
        glFinish();
        var samples = new double[n];
        var pixel = GCHandle.Alloc(new byte[4], GCHandleType.Pinned);
        try
        {
            for (int i = 0; i < n; i++)
            {
                if (beforeDraw != null) beforeDraw(i);
                var watch = Stopwatch.StartNew();
                draw();
                glReadPixels(width / 2, height / 2, 1, 1, 0x1908, 0x1401, pixel.AddrOfPinnedObject());
                samples[i] = watch.Elapsed.TotalMilliseconds;
            }
        }
        finally { pixel.Free(); }
        Array.Sort(samples);
        return samples;
    }

    static void PrintDraws(string pass, int width, int height, double[] times)
    {
        Console.WriteLine("{0} {1}x{2}: {3} draws with pixel readback, median {4:F3} ms, p95 {5:F3} ms", pass, width, height,
            times.Length, (times[times.Length / 2 - 1] + times[times.Length / 2]) * 0.5,
            times[(int)Math.Ceiling(0.95 * times.Length) - 1]);
    }

    static void ProbeAerial(Dictionary<string, uint> programs)
    {
        const float fairHaze = 0.6062f;
        uint trans = programs["transmittance"];
        FullscreenProgram(trans);
        glUniform1f(glGetUniformLocation(trans, "skyHaze"), fairHaze);
        glViewport(0, 0, 256, 64);
        glDrawArrays(4, 0, 3);
        Texture2D(0, 256, 64, null, true);

        uint multi = programs["multiscatter"];
        FullscreenProgram(multi);
        glUniform1i(glGetUniformLocation(multi, "tTransmittance"), 0);
        glUniform1f(glGetUniformLocation(multi, "skyHaze"), fairHaze);
        glViewport(0, 0, 32, 32);
        glDrawArrays(4, 0, 3);
        Texture2D(4, 32, 32, null, true);

        uint aerial = programs["aerial"], probe = programs["aerialProbe"];
        var old = new byte[4];
        var current = new byte[4];
        // Apparent solar elevations for Camões, 4 Dec 16:41 and 14 Jun 08:30, 17:30.
        foreach (var fixture in new[] {
            new[] { 5.007f, 0.0027f, 340, 0.000018f, 480 },
            new[] { 24.355f, 0.000018f, 480, 0.000018f, 480 },
            new[] { 38.642f, 0.000037f, 510, 0.000037f, 510 }
        }) {
            float elevation = fixture[0] * (float)(Math.PI / 180);
            float x = (float)Math.Cos(elevation), y = (float)Math.Sin(elevation);
            FullscreenProgram(aerial);
            glUniform1i(glGetUniformLocation(aerial, "tTransmittance"), 0);
            glUniform1i(glGetUniformLocation(aerial, "tSkyMulti"), 4);
            glUniform1f(glGetUniformLocation(aerial, "skyHaze"), fairHaze);
            glUniform1f(glGetUniformLocation(aerial, "skyObserver"), 0.082f);
            glUniform3f(glGetUniformLocation(aerial, "uSunDir"), x, y, 0);
            glViewport(0, 0, 256, 32);
            glDrawArrays(4, 0, 3);
            Texture2D(6, 256, 32, null, true);

            FullscreenProgram(probe);
            glUniform1i(glGetUniformLocation(probe, "tProbe"), 6);
            glUniform3f(glGetUniformLocation(probe, "uSunDir"), x, y, 0);
            glUniform4f(glGetUniformLocation(probe, "uProbeFog"), fixture[1], fixture[2], fixture[3], fixture[4]);
            glViewport(0, 0, 2, 1);
            foreach (int distance in new[] { 10, 2000 }) {
                glUniform1f(glGetUniformLocation(probe, "uProbeDistance"), distance);
                glDrawArrays(4, 0, 3);
                Pixel(0, 0, old);
                Pixel(1, 0, current);
                float scale = distance == 10 ? 255 * 64 : 255 * 4;
                Console.WriteLine("Camões {0:F3}° {1} m old/new: T_air {2:F5}/{3:F5}, L_air {4:F5}/{5:F5}, T_fog {6:F3}/{7:F3}",
                    fixture[0], distance, 1-old[0]/scale, 1-current[0]/scale,
                    old[1]/scale, current[1]/scale, old[2]/255f, current[2]/255f);
                if (distance == 10 && old[0] < current[0]*4)
                    throw new InvalidOperationException("10 m transmittance regression");
                if (distance == 2000 && fixture[0] < 6 && (old[2] > 4 || current[2] < 245))
                    throw new InvalidOperationException("Fair-weather visibility regression");
            }
        }
    }

    static partial void BenchmarkInversion(uint program);

    static void Benchmark(Dictionary<string, uint> programs, string sources)
    {
        uint framebuffer;
        uint image = Texture2D(7, 1280, 720, null);
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glFramebufferTexture2D(0x8D40, 0x8CE0, 0x0DE1, image, 0);
        if (glCheckFramebufferStatus(0x8D40) != 0x8CD5) throw new InvalidOperationException("Incomplete framebuffer");
        glViewport(0, 0, 1280, 720);
        glClearColor(0.25f, 0.5f, 0.75f, 1);
        glClear(0x4000);
        var clear = new byte[4];
        Pixel(0, 0, clear);
        CheckGl("Framebuffer clear probe");
        if (clear[2] < 180) throw new InvalidOperationException("Framebuffer clear probe: " + string.Join(",", clear));
        uint triangle;
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60), new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        uint trans = programs["transmittance"];
        FullscreenProgram(trans);
        glUniform1f(glGetUniformLocation(trans, "skyHaze"), 1.28f);
        PrintDraws("Transmittance", 256, 64, TimeDraws(256, 64, 20));
        var zenith = new byte[4];
        var horizon = new byte[4];
        Pixel(0, 0, zenith);
        Pixel(254, 0, horizon);
        CheckGl("Transmittance pixel readback");
        Console.WriteLine("Transmittance probes: {0} / {1}", string.Join(",", zenith), string.Join(",", horizon));
        if (!(zenith[0] > zenith[1] && zenith[1] > zenith[2] &&
              horizon[0] < zenith[0] && horizon[2] < zenith[2]))
            throw new InvalidOperationException("Unexpected transmittance samples");
        Texture2D(0, 256, 64, null, true);

        uint multi = programs["multiscatter"];
        FullscreenProgram(multi);
        glUniform1i(glGetUniformLocation(multi, "tTransmittance"), 0);
        glUniform1f(glGetUniformLocation(multi, "skyHaze"), 1.28f);
        PrintDraws("Multiple-scattering", 32, 32, TimeDraws(32, 32, 20));
        Texture2D(4, 32, 32, null, true);
        foreach (var name in new[] { "skyView", "aerial" })
        {
            uint lut = programs[name];
            FullscreenProgram(lut);
            glUniform1i(glGetUniformLocation(lut, "tTransmittance"), 0);
            glUniform1i(glGetUniformLocation(lut, "tSkyMulti"), 4);
            glUniform1f(glGetUniformLocation(lut, "skyHaze"), 1.28f);
            glUniform1f(glGetUniformLocation(lut, "skyObserver"), 0.082f);
            glUniform3f(glGetUniformLocation(lut, "uSunDir"), 0.45f, 0.64f, -0.6228f);
            int width = name == "skyView" ? 192 : 256, height = name == "skyView" ? 108 : 32;
            PrintDraws(name, width, height, TimeDraws(width, height, 20));
            if (name == "aerial") Texture2D(6, width, height, null, true);
        }

        Texture3D(1, 40, File.ReadAllBytes(Path.Combine(sources, "shape.rgba")));
        Texture3D(2, 28, File.ReadAllBytes(Path.Combine(sources, "detail.rgba")));
        Texture2D(3, 128, 128, File.ReadAllBytes(Path.Combine(sources, "weather.rgba")));
        NoiseMipmaps(true, true);
        uint clouds = programs["clouds"];
        FullscreenProgram(clouds);
        glUniform1i(glGetUniformLocation(clouds, "tTransmittance"), 0);
        glUniform1i(glGetUniformLocation(clouds, "skyShapeNoise"), 1);
        glUniform1i(glGetUniformLocation(clouds, "skyDetailNoise"), 2);
        glUniform1i(glGetUniformLocation(clouds, "skyCumulusShape"), 1);
        glUniform1i(glGetUniformLocation(clouds, "skyCumulusDetail"), 2);
        glUniform1i(glGetUniformLocation(clouds, "skyWeatherMap"), 3);
        glUniform1i(glGetUniformLocation(clouds, "skyHistory"), 5);
        glUniform1i(glGetUniformLocation(clouds, "tAerialPerspective"), 6);
        glUniform1f(glGetUniformLocation(clouds, "skyHaze"), 1.28f);
        glUniform1f(glGetUniformLocation(clouds, "skyCameraAltitude"), 0.082f);
        glUniform1f(glGetUniformLocation(clouds, "skyWeatherRain"), 0.63f);
        glUniform2f(glGetUniformLocation(clouds, "skyCloudAnchor"), -87.924f, 105.294f);
        glUniform2f(glGetUniformLocation(clouds, "skyWindDir"), 0.966f, -0.259f);
        glUniform3f(glGetUniformLocation(clouds, "uSunDir"), 0.45f, 0.64f, -0.6228f);
        glUniform3f(glGetUniformLocation(clouds, "skyCloudAmbient"), 0.31f, 0.42f, 0.58f);
        glUniform4f(glGetUniformLocation(clouds, "skyLayerCover"), 0.78f, 0.69f, 0.76f, 0.35f);
        float c = (float)Math.Cos(0.26), s = (float)Math.Sin(0.26);
        glUniformMatrix4fv(glGetUniformLocation(clouds, "skyCameraMatrix"), 1, 0,
            new float[] { 1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1 });
        glUniformMatrix4fv(glGetUniformLocation(clouds, "skyProjectionInverse"), 1, 0,
            new float[] { 1.02f,0,0,0, 0,0.574f,0,0, 0,0,0,0, 0,0,-1,1 });
        glUniformMatrix4fv(glGetUniformLocation(clouds, "skyPreviousViewProjection"), 1, 0,
            new float[] { 1/1.02f,0,0,0, 0,c/0.574f,s,s, 0,s/0.574f,-c,-c, 0,0,0,0 });
        var alpha = new byte[4];
        foreach (var quality in new[] { new[] { 640, 360, 18, 3 }, new[] { 1280, 720, 26, 4 } })
        {
            int width = quality[0], height = quality[1];
            glUniform1i(glGetUniformLocation(clouds, "skySteps"), quality[2]);
            glUniform1i(glGetUniformLocation(clouds, "skyLightSteps"), quality[3]);
            glUniform1f(glGetUniformLocation(clouds, "skyInterleave"), width == 1280 ? 1 : 0);
            glUniform1f(glGetUniformLocation(clouds, "skyHistoryWeight"), 0);
            Texture2D(5, width, height, null);
            glViewport(0, 0, width, height);
            glDrawArrays(4, 0, 3);
            glCopyTexSubImage2D(0x0DE1, 0, 0, 0, 0, 0, width, height);
            glUniform1f(glGetUniformLocation(clouds, "skyHistoryWeight"), 0.83f);
            int frame = glGetUniformLocation(clouds, "skyFrame");
            PrintDraws("Clouds with history", width, height, TimeDraws(width, height, 20,
                i => glUniform1f(frame, i)));
            Pixel(width / 2, height * 3 / 4, alpha);
            if (alpha[3] < 4 || alpha[0] + alpha[1] + alpha[2] < 4)
                throw new InvalidOperationException("Atlantic front did not produce visible cloud at the probe pixel");
            Console.WriteLine("Cloud probe rgba: {0},{1},{2},{3}", alpha[0], alpha[1], alpha[2], alpha[3]);
        }
        ProbeAerial(programs);
        BenchmarkInversion(programs["inversionLogDepth"]);
        CheckGl("Sky shader benchmark");
    }

    public static void Run(string angleDirectory, string sources, bool benchmark, int galaxySites, int horizonSites,
        bool stipple, int daylightSites, bool daylightBaseline, bool occlusion, bool occlusionBaseline)
    {
        RunWithProfile(angleDirectory, sources, benchmark, galaxySites, horizonSites, stipple, daylightSites,
            daylightBaseline, occlusion, occlusionBaseline, null);
    }

    static void RunWithProfile(string angleDirectory, string sources, bool benchmark, int galaxySites, int horizonSites,
        bool stipple, int daylightSites, bool daylightBaseline, bool occlusion, bool occlusionBaseline,
        Action<Dictionary<string, uint>, string> profile, Action<string, uint, string> linkReport = null)
    {
        if (!SetDllDirectory(angleDirectory)) throw new InvalidOperationException("SetDllDirectory");
        IntPtr display = eglGetDisplay(IntPtr.Zero), config;
        int major, minor, count;
        Check(display != IntPtr.Zero, "eglGetDisplay");
        Check(eglInitialize(display, out major, out minor) != 0, "eglInitialize");
        try
        {
            Check(eglBindAPI(0x30A0) != 0, "eglBindAPI");
            Check(eglChooseConfig(display, new[] { 0x3033, 1, 0x3040, 0x40, 0x3024, 8, 0x3023, 8, 0x3022, 8, 0x3021, 8, 0x3038 },
                out config, 1, out count) != 0 && count > 0, "eglChooseConfig");
            int width = benchmark ? 1280 : 16, height = benchmark ? 720 : 16;
            var surface = eglCreatePbufferSurface(display, config, new[] { 0x3057, width, 0x3056, height, 0x3038 });
            Check(surface != IntPtr.Zero, "eglCreatePbufferSurface");
            var context = eglCreateContext(display, config, IntPtr.Zero, new[] { 0x3098, 3, 0x3038 });
            Check(context != IntPtr.Zero, "eglCreateContext");
            Check(eglMakeCurrent(display, surface, surface, context) != 0, "eglMakeCurrent");
            Console.WriteLine(Marshal.PtrToStringAnsi(glGetString(0x1F01)));
            var programs = new Dictionary<string, uint>();
            foreach (var vertex in Directory.GetFiles(sources, "*.vert.glsl"))
            {
                var name = Path.GetFileName(vertex).Replace(".vert.glsl", "");
                var watch = System.Diagnostics.Stopwatch.StartNew();
                var vs = Compile(vertex, 0x8B31);
                var fs = Compile(Path.Combine(sources, name + ".frag.glsl"), 0x8B30);
                var program = glCreateProgram();
                glAttachShader(program, vs);
                glAttachShader(program, fs);
                glLinkProgram(program);
                int linked;
                glGetProgramiv(program, 0x8B82, out linked);
                if (linked == 0)
                {
                    var log = new StringBuilder(16000);
                    int length;
                    glGetProgramInfoLog(program, log.Capacity, out length, log);
                    if (linkReport == null) throw new InvalidOperationException(name + ": " + log);
                    linkReport(name, 0, log.ToString());
                    glDeleteProgram(program);
                    glDeleteShader(vs);
                    glDeleteShader(fs);
                    continue;
                }
                if (linkReport != null) linkReport(name, program, null);
                else Console.WriteLine(name + " OK " + watch.ElapsedMilliseconds + " ms");
                programs.Add(name, program);
                glDeleteShader(vs);
                glDeleteShader(fs);
            }
            if (benchmark) Benchmark(programs, sources);
            if (galaxySites > 0) ProfileGalaxy(programs, sources, galaxySites);
            if (horizonSites > 0) ProfileHorizon(programs, sources, horizonSites);
            if (stipple) ProfileHorizon(programs, sources, 1, true);
            if (daylightSites > 0) ProfileDaylight(programs, sources, daylightSites, daylightBaseline);
            if (occlusion) ProfileOcclusion(programs, sources, occlusionBaseline);
            if (profile != null) profile(programs, sources);
            foreach (uint program in programs.Values) glDeleteProgram(program);
        }
        finally { eglTerminate(display); }
    }
}
