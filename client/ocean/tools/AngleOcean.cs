using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

public static class AngleOcean
{
    const uint Texture2D = 0x0DE1, TextureArray = 0x8C1A, ArrayBuffer = 0x8892, IndexBuffer = 0x8893;
    const uint TimeElapsed = 0x88BF, GpuDisjoint = 0x8FBB, QueryResult = 0x8866;
    const int Width = 2560, Height = 1440, Warmup = 48, Samples = 90;

    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool SetDllDirectory(string path);
    [DllImport("libEGL")] static extern IntPtr eglGetDisplay(IntPtr display);
    [DllImport("libEGL")] static extern int eglInitialize(IntPtr display, out int major, out int minor);
    [DllImport("libEGL")] static extern int eglBindAPI(int api);
    [DllImport("libEGL")] static extern int eglChooseConfig(IntPtr display, int[] attributes, out IntPtr config, int max, out int count);
    [DllImport("libEGL")] static extern IntPtr eglCreatePbufferSurface(IntPtr display, IntPtr config, int[] attributes);
    [DllImport("libEGL")] static extern IntPtr eglCreateContext(IntPtr display, IntPtr config, IntPtr share, int[] attributes);
    [DllImport("libEGL")] static extern int eglMakeCurrent(IntPtr display, IntPtr draw, IntPtr read, IntPtr context);
    [DllImport("libEGL")] static extern int eglTerminate(IntPtr display);
    [DllImport("libEGL")] static extern IntPtr eglGetProcAddress(string name);
    [DllImport("libGLESv2")] static extern IntPtr glGetString(uint key);
    [DllImport("libGLESv2")] static extern void glGetIntegerv(uint key, out int value);
    [DllImport("libGLESv2")] static extern uint glGetError();
    [DllImport("libGLESv2")] static extern void glFinish();
    [DllImport("libGLESv2")] static extern uint glCreateShader(uint type);
    [DllImport("libGLESv2")] static extern void glShaderSource(uint shader, int count,
        [MarshalAs(UnmanagedType.LPArray, ArraySubType=UnmanagedType.LPStr)] string[] text, IntPtr lengths);
    [DllImport("libGLESv2")] static extern void glCompileShader(uint shader);
    [DllImport("libGLESv2")] static extern void glGetShaderiv(uint shader, uint key, out int value);
    [DllImport("libGLESv2")] static extern void glGetShaderInfoLog(uint shader, int max, IntPtr size, StringBuilder log);
    [DllImport("libGLESv2")] static extern void glDeleteShader(uint shader);
    [DllImport("libGLESv2")] static extern uint glCreateProgram();
    [DllImport("libGLESv2")] static extern void glAttachShader(uint program, uint shader);
    [DllImport("libGLESv2")] static extern void glLinkProgram(uint program);
    [DllImport("libGLESv2")] static extern void glGetProgramiv(uint program, uint key, out int value);
    [DllImport("libGLESv2")] static extern void glGetProgramInfoLog(uint program, int max, IntPtr size, StringBuilder log);
    [DllImport("libGLESv2")] static extern void glDeleteProgram(uint program);
    [DllImport("libGLESv2")] static extern void glUseProgram(uint program);
    [DllImport("libGLESv2")] static extern void glViewport(int x, int y, int width, int height);
    [DllImport("libGLESv2")] static extern void glClear(uint mask);
    [DllImport("libGLESv2")] static extern void glEnable(uint state);
    [DllImport("libGLESv2")] static extern void glDisable(uint state);
    [DllImport("libGLESv2")] static extern void glDepthMask(byte flag);
    [DllImport("libGLESv2")] static extern void glColorMask(byte r, byte g, byte b, byte a);
    [DllImport("libGLESv2")] static extern void glBlendFunc(uint src, uint dst);
    [DllImport("libGLESv2")] static extern void glBlendFuncSeparate(uint src, uint dst, uint srcAlpha, uint dstAlpha);
    [DllImport("libGLESv2")] static extern void glDrawElements(uint mode, int count, uint type, IntPtr indices);
    [DllImport("libGLESv2")] static extern void glDrawArrays(uint mode, int first, int count);
    [DllImport("libGLESv2")] static extern void glDepthFunc(uint function);
    [DllImport("libGLESv2")] static extern void glReadPixels(int x, int y, int width, int height, uint format, uint type, IntPtr pixels);
    [DllImport("libGLESv2")] static extern void glClearColor(float r, float g, float b, float a);
    [DllImport("libGLESv2")] static extern void glGenTextures(int count, out uint texture);
    [DllImport("libGLESv2")] static extern void glDeleteTextures(int count, uint[] textures);
    [DllImport("libGLESv2")] static extern void glActiveTexture(uint unit);
    [DllImport("libGLESv2")] static extern void glBindTexture(uint target, uint texture);
    [DllImport("libGLESv2")] static extern void glTexParameteri(uint target, uint parameter, int value);
    [DllImport("libGLESv2")] static extern void glTexImage2D(uint target, int level, int format, int width, int height,
        int border, uint channels, uint type, byte[] data);
    [DllImport("libGLESv2")] static extern void glTexImage3D(uint target, int level, int format, int width, int height,
        int depth, int border, uint channels, uint type, byte[] data);
    [DllImport("libGLESv2")] static extern void glGenerateMipmap(uint target);
    [DllImport("libGLESv2")] static extern void glGenFramebuffers(int count, out uint frame);
    [DllImport("libGLESv2")] static extern void glBindFramebuffer(uint target, uint frame);
    [DllImport("libGLESv2")] static extern void glDeleteFramebuffers(int count, ref uint frame);
    [DllImport("libGLESv2")] static extern void glFramebufferTexture2D(uint target, uint attachment, uint textarget, uint texture, int level);
    [DllImport("libGLESv2")] static extern uint glCheckFramebufferStatus(uint target);
    [DllImport("libGLESv2")] static extern void glGenRenderbuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glBindRenderbuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern void glRenderbufferStorage(uint target, uint format, int width, int height);
    [DllImport("libGLESv2")] static extern void glFramebufferRenderbuffer(uint target, uint attachment, uint type, uint buffer);
    [DllImport("libGLESv2")] static extern void glGenBuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glDeleteBuffers(int count, uint[] buffers);
    [DllImport("libGLESv2")] static extern void glBindBuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern void glBufferData(uint target, IntPtr len, byte[] data, uint usage);
    [DllImport("libGLESv2")] static extern int glGetAttribLocation(uint program, string name);
    [DllImport("libGLESv2")] static extern void glEnableVertexAttribArray(uint index);
    [DllImport("libGLESv2")] static extern void glVertexAttribPointer(uint index, int size, uint type,
        byte normalized, int stride, IntPtr pointer);
    [DllImport("libGLESv2")] static extern int glGetUniformLocation(uint program, string name);
    [DllImport("libGLESv2")] static extern void glUniform1i(int location, int value);
    [DllImport("libGLESv2")] static extern void glUniform1fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glUniform2fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glUniform3fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glUniform4fv(int location, int count, float[] value);
    [DllImport("libGLESv2")] static extern void glUniformMatrix4fv(int location, int count, byte transpose, float[] value);

    delegate void CreateQuery(int count, out uint query);
    delegate void BeginQuery(uint target, uint query);
    delegate void EndQuery(uint target);
    delegate void ReadQuery(uint query, uint key, out ulong value);
    delegate void DeleteQuery(int count, ref uint query);

    static T Proc<T>(string name) where T : class
    {
        return (T)(object)Marshal.GetDelegateForFunctionPointer(eglGetProcAddress(name), typeof(T));
    }

    static void Check(bool success, string operation)
    {
        if (!success) throw new InvalidOperationException(operation);
    }

    static uint Compile(uint type, string file)
    {
        uint shader = glCreateShader(type);
        glShaderSource(shader, 1, new[] { File.ReadAllText(file) }, IntPtr.Zero);
        glCompileShader(shader);
        int ok;
        glGetShaderiv(shader, 0x8B81, out ok);
        if (ok == 0) {
            var log = new StringBuilder(16000);
            glGetShaderInfoLog(shader, log.Capacity, IntPtr.Zero, log);
            throw new InvalidOperationException(file + ": " + log);
        }
        return shader;
    }

    static uint Program(string prefix)
    {
        uint vs = Compile(0x8B31, prefix + ".vert.glsl"), fs = Compile(0x8B30, prefix + ".frag.glsl");
        uint program = glCreateProgram();
        glAttachShader(program, vs);
        glAttachShader(program, fs);
        glLinkProgram(program);
        glDeleteShader(vs);
        glDeleteShader(fs);
        int ok;
        glGetProgramiv(program, 0x8B82, out ok);
        if (ok == 0) {
            var log = new StringBuilder(16000);
            glGetProgramInfoLog(program, log.Capacity, IntPtr.Zero, log);
            throw new InvalidOperationException(prefix + ": " + log);
        }
        return program;
    }

    static uint Texture(uint target, uint slot, int w, int h, byte[] data, bool mip)
    {
        glActiveTexture(0x84C0 + slot);
        uint texture;
        glGenTextures(1, out texture);
        glBindTexture(target, texture);
        glTexParameteri(target, 0x2801, mip ? 0x2703 : slot == 0 ? 0x2600 : 0x2601);
        glTexParameteri(target, 0x2800, slot == 0 ? 0x2600 : 0x2601);
        glTexParameteri(target, 0x2802, mip ? 0x2901 : 0x812F);
        glTexParameteri(target, 0x2803, mip ? 0x2901 : 0x812F);
        if (target == TextureArray) glTexImage3D(target, 0, 0x8058, w, h, data.Length / (w * h * 4), 0, 0x1908, 0x1401, data);
        else glTexImage2D(target, 0, 0x8058, w, h, 0, 0x1908, 0x1401, data);
        if (mip) glGenerateMipmap(target);
        return texture;
    }

    static uint Upload(uint target, byte[] bytes)
    {
        uint buffer;
        glGenBuffers(1, out buffer);
        glBindBuffer(target, buffer);
        glBufferData(target, new IntPtr(bytes.Length), bytes, 0x88E4);
        return buffer;
    }

    static void Attribute(uint program, uint buffer, string name, int size)
    {
        uint index = (uint)glGetAttribLocation(program, name);
        glBindBuffer(ArrayBuffer, buffer);
        glEnableVertexAttribArray(index);
        glVertexAttribPointer(index, size, 0x1406, 0, 0, IntPtr.Zero);
    }

    static float[] Floats(byte[] data)
    {
        var result = new float[data.Length / 4];
        Buffer.BlockCopy(data, 0, result, 0, data.Length);
        return result;
    }

    static void Uniforms(uint program, Dictionary<string, byte[]> data, string model)
    {
        glUseProgram(program);
        foreach (var name in new[] { "viewMatrix", "projectionMatrix", "modelMatrix" })
            glUniformMatrix4fv(glGetUniformLocation(program, name), 1, 0, Floats(data[name == "modelMatrix" ? model : name]));
        glUniform3fv(glGetUniformLocation(program, "cameraPosition"), 1, Floats(data["cameraPosition"]));
        string[] samplers = { "oCoastMap", "oCoastPages", "oCoastShore", "oFoamPattern", "oReflection", "tCloudShadow",
            "tAerialPerspective", "tWaterSkyView", "tGroundAerial", "uRiverTexture" };
        int[] slots = { 0, 1, 9, 2, 3, 3, 4, 5, 4, 8 };
        for (int i = 0; i < samplers.Length; i++) glUniform1i(glGetUniformLocation(program, samplers[i]), slots[i]);
        if (data.ContainsKey("riverMatrix"))
            glUniformMatrix4fv(glGetUniformLocation(program, "uRiverMatrix"), 1, 0, Floats(data["riverMatrix"]));
        if (data.ContainsKey("oceanReflectionMatrix"))
            glUniformMatrix4fv(glGetUniformLocation(program, "oReflectionMatrix"), 1, 0, Floats(data["oceanReflectionMatrix"]));
        foreach (var field in data) {
            if (field.Key[0] < '1' || field.Key[0] > '4') continue;
            int location = glGetUniformLocation(program, field.Key.Substring(1));
            if (location < 0) continue;
            var values = Floats(field.Value);
            switch (field.Key[0]) {
                case '1': glUniform1fv(location, values.Length, values); break;
                case '2': glUniform2fv(location, values.Length / 2, values); break;
                case '3': glUniform3fv(location, values.Length / 3, values); break;
                case '4': glUniform4fv(location, values.Length / 4, values); break;
            }
        }
    }

    static double[] Benchmark(string file, uint surface, uint spray, uint stormSpray,
        uint floor, uint ground, uint shoreLightMask, uint horizonSky, uint[] atmosphere, uint sceneFrame)
    {
        var data = new Dictionary<string, byte[]>();
        using (var stream = File.OpenRead(file))
        using (var input = new BinaryReader(stream)) {
            while (stream.Position < stream.Length) {
                string key = Encoding.ASCII.GetString(input.ReadBytes(input.ReadInt32()));
                data.Add(key, input.ReadBytes(input.ReadInt32()));
            }
        }
        byte[] vector = data.ContainsKey("vectorAtlas") ? data["vectorAtlas"] : new byte[130 * 130];
        var vectorRgba = new byte[vector.Length * 4];
        for (int i = 0; i < vector.Length; i++) vectorRgba[4 * i] = vector[i];
        var textures = new[] {
            Texture(Texture2D, 0, 32, 128, data["map"], false), Texture(TextureArray, 1, 128, 128, data["atlas"], false),
            Texture(Texture2D, 2, 128, 128, data["foam"], true),
            data.ContainsKey("oceanReflection") ? Texture(Texture2D, 3, 960, 600, data["oceanReflection"], false)
                : Texture(Texture2D, 3, 1, 1, new byte[4], false),
            Texture(Texture2D, 4, 1, 1, data.ContainsKey("aerial") ? data["aerial"] : new byte[4], false),
            Texture(Texture2D, 5, 1, 1, data.ContainsKey("sky") ? data["sky"] : new byte[4], false),
            data.ContainsKey("riverReflection") ? Texture(Texture2D, 8, 64, 64, data["riverReflection"], true)
                : Texture(Texture2D, 8, 1, 1, new byte[4], false),
            Texture(TextureArray, 9, 130, 130, vectorRgba, false)
        };
        if (atmosphere != null) {
            glDeleteTextures(2, new[] { textures[4], textures[5] });
            var skyTextures = RenderAtmosphere(atmosphere, sceneFrame, data);
            textures[4] = skyTextures[3];
            textures[5] = skyTextures[2];
            glDeleteTextures(2, new[] { skyTextures[0], skyTextures[1] });
        }
        bool inland = data.ContainsKey("aWater");
        if (inland) surface = ground;
        uint positions = Upload(ArrayBuffer, data["positions"]), spacing = Upload(ArrayBuffer, data["spacing"]);
        uint water = inland ? Upload(ArrayBuffer, data["aWater"]) : 0;
        uint indices = Upload(IndexBuffer, data["indices"]), particles = Upload(ArrayBuffer, data["spray"]);
        Uniforms(surface, data, "modelMatrix");
        Uniforms(spray, data, "sprayModel");
        uint stormParticles = 0;
        if (data.ContainsKey("stormSpray")) {
            stormParticles = Upload(ArrayBuffer, data["stormSpray"]);
            Uniforms(stormSpray, data, "stormSprayModel");
        }
        bool hasFloor = data.ContainsKey("floorIndices");
        uint floorPositions = 0, floorSpacing = 0, floorIndices = 0;
        if (hasFloor) {
            floorPositions = Upload(ArrayBuffer, data["floorPositions"]);
            floorSpacing = Upload(ArrayBuffer, data["floorSpacing"]);
            floorIndices = Upload(IndexBuffer, data["floorIndices"]);
            Uniforms(floor, data, "floorModel");
        }
        Action renderFloor = () => {
            glUseProgram(floor);
            glDepthFunc(0x0201);
            glBindBuffer(IndexBuffer, floorIndices);
            Attribute(floor, floorPositions, "position", 3);
            Attribute(floor, floorSpacing, "aSpacing", 1);
            glDrawElements(4, data["floorIndices"].Length / 4, 0x1405, IntPtr.Zero);
            glDepthFunc(0x0203);
        };
        Action<uint> drawSurface = program => {
            glUseProgram(program);
            glBindBuffer(IndexBuffer, indices);
            Attribute(program, positions, "position", 3);
            if (inland) {
                Attribute(program, spacing, "uv", 2);
                Attribute(program, water, "aWater", 3);
            } else Attribute(program, spacing, "aSpacing", 1);
            glDrawElements(4, data["indices"].Length / 4, 0x1405, IntPtr.Zero);
        };
        Action renderSurface = () => drawSurface(surface);
        if (data.ContainsKey("horizonProbe")) {
            Uniforms(horizonSky, data, "modelMatrix");
            glUniform1i(glGetUniformLocation(horizonSky, "tSkyView"), 5);
            glUniform1i(glGetUniformLocation(horizonSky, "skyShapeNoise"), 10);
            glDisable(0x0B71);
            glDrawArrays(4, 0, 3);
            var readback = new byte[Width * Height * 4];
            var pin = GCHandle.Alloc(readback, GCHandleType.Pinned);
            try {
                glReadPixels(0, 0, Width, Height, 0x1908, 0x1401, pin.AddrOfPinnedObject());
                File.WriteAllBytes(file + ".sky.rgba", readback);
            } finally { pin.Free(); }
            glEnable(0x0B71);
        }
        Action<bool> renderSpray = includeStorm => {
            bool includeLegacy = data["spray"].Length > 0;
            if (!includeLegacy && (!includeStorm || stormParticles == 0)) return;
            glDepthMask(0);
            glEnable(0x0BE2);
            if (includeLegacy) {
                glUseProgram(spray);
                Attribute(spray, particles, "position", 3);
                glDrawArrays(0, 0, data["spray"].Length / 12);
            }
            if (includeStorm && stormParticles != 0) {
                glUseProgram(stormSpray);
                Attribute(stormSpray, stormParticles, "position", 3);
                glDrawArrays(0, 0, data["stormSpray"].Length / 12);
            }
            glDisable(0x0BE2);
            glDepthMask(1);
        };
        bool shoreLight = data.ContainsKey("shoreLightProbe");
        if (shoreLight || data.ContainsKey("artefactProbe")) {
            const int width = 1280, height = 720;
            if (shoreLight) Uniforms(shoreLightMask, data, "modelMatrix");
            var readback = new byte[width * height * 4];
            var pin = GCHandle.Alloc(readback, GCHandleType.Pinned);
            glViewport(0, 0, width, height);
            glClearColor(0, 0, 0, 0);
            try {
                int[] terms = data.ContainsKey("foamReplay") ? new[] { 0, 16 } :
                    data.ContainsKey("harbourWeatherProbe") ? new[] { 0, 16, 17, 18 } :
                    data.ContainsKey("openSeaProbe") ? new[] { 16, 17, 18, 19, 20, 21, 22 } :
                    data.ContainsKey("openSeaGuard") ? new[] { 0, 24 } :
                    data.ContainsKey("oceanReflection") ? new[] { 0, 16, 17, 18 } :
                    data.ContainsKey("marinaProbe") ? new[] { 0, 16, 17 } :
                    data.ContainsKey("seaEdgeFoamProbe") ? new[] { 16, 17, 18 } :
                    data.ContainsKey("duskWaterProbe") ? new[] { 0, 16, 19, 20 } :
                    shoreLight ? new[] { 0, 16 } : new[] { 0, 16, 17 };
                foreach (int term in terms) {
                    uint program = shoreLight && term >= 16 ? shoreLightMask : surface;
                    glClear(0x4100);
                    glUseProgram(program);
                    glUniform1i(glGetUniformLocation(program, "oProbeTerm"), term);
                    drawSurface(program);
                    glReadPixels(0, 0, width, height, 0x1908, 0x1401, pin.AddrOfPinnedObject());
                    File.WriteAllBytes(file + "." + term + ".rgba", readback);
                }
            }
            finally {
                pin.Free();
                glViewport(0, 0, Width, Height);
                glClearColor(8.0f / 255, 8.0f / 255, 8.0f / 255, 1);
            }
            glUseProgram(surface);
            glUniform1i(glGetUniformLocation(surface, "oProbeTerm"), 0);
        }
        if (data.ContainsKey("estuaryTrace"))
            TraceEstuary(surface, renderSurface, Floats(data["surfaceTrace"]), Floats(data["estuaryTrace"])[0] > 0,
                inland, data.ContainsKey("plumeSamples") ? Floats(data["plumeSamples"]) : null,
                data.ContainsKey("riverProbe"), data.ContainsKey("riverMatrix"));
        else if (data.ContainsKey("reflectionProbe"))
            TraceReflection(surface, renderSurface, Floats(data["surfaceTrace"]));
        else if (data.ContainsKey("shoalProbe"))
            TraceShoal(surface, renderSurface);
        else if (data.ContainsKey("surfaceTrace") && !data.ContainsKey("atlasSeamRow") && !data.ContainsKey("lakeSamples"))
            TraceSurface(surface, renderSurface, Floats(data["surfaceTrace"]));
        var create = Proc<CreateQuery>("glGenQueriesEXT");
        var begin = Proc<BeginQuery>("glBeginQueryEXT");
        var end = Proc<EndQuery>("glEndQueryEXT");
        var read = Proc<ReadQuery>("glGetQueryObjectui64vEXT");
        var delete = Proc<DeleteQuery>("glDeleteQueriesEXT");
        var queries = new uint[Samples];
        int disjoint;
        glGetIntegerv(GpuDisjoint, out disjoint);
        for (int i = 0; i < queries.Length; i++) create(1, out queries[i]);
        bool isolated = Environment.GetEnvironmentVariable("OCEAN_SYNC_SAMPLES") == "1";
        for (int i = -Warmup; i < Samples; i++) {
            glClear(0x4100);
            // Optional diagnostic: drain previous submissions before timing a draw.
            if (isolated) glFinish();
            if (i >= 0) begin(TimeElapsed, queries[i]);
            renderSurface();
            if (hasFloor) renderFloor();
            renderSpray(true);
            if (i >= 0) end(TimeElapsed);
            if (i == -1) glFinish();
        }
        glFinish();
        uint drawError = glGetError();
        Check(drawError == 0, file + ": draw GL error 0x" + drawError.ToString("X"));
        var pixels = new byte[Width * Height * 4];
        var pixelBuffer = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        try { glReadPixels(0, 0, Width, Height, 0x1908, 0x1401, pixelBuffer.AddrOfPinnedObject()); }
        finally { pixelBuffer.Free(); }
        uint readError = glGetError();
        Check(readError == 0, file + ": read GL error 0x" + readError.ToString("X"));
        if (data.ContainsKey("stormProbe")) {
            File.WriteAllBytes(file + ".rgba", pixels);
            bool sprayProbe = data.ContainsKey("sprayProbe");
            if (stormParticles != 0 || sprayProbe) {
                glClear(0x4100);
                renderSurface();
                if (hasFloor) renderFloor();
                if (!sprayProbe) renderSpray(false);
                pixelBuffer = GCHandle.Alloc(pixels, GCHandleType.Pinned);
                try { glReadPixels(0, 0, Width, Height, 0x1908, 0x1401, pixelBuffer.AddrOfPinnedObject()); }
                finally { pixelBuffer.Free(); }
                File.WriteAllBytes(file + ".surface.rgba", pixels);
            }
        }
        if (data.ContainsKey("sprayVisibilityProbe")) {
            const int width = 1280, height = 720;
            float scale = Floats(data["1oPointScale"])[0];
            uint[] sprayPrograms = stormParticles == 0 ? new[] { spray } : new[] { spray, stormSpray };
            foreach (uint program in sprayPrograms) {
                glUseProgram(program);
                glUniform1fv(glGetUniformLocation(program, "oPointScale"), 1, new[] { scale * height / Height });
            }
            glViewport(0, 0, width, height);
            float[] horizon = Floats(data["sprayVisibilityProbe"]);
            glClearColor(horizon[0], horizon[1], horizon[2], 0);
            var readback = new byte[width * height * 4];
            var pin = GCHandle.Alloc(readback, GCHandleType.Pinned);
            try {
                glClear(0x4100);
                renderSurface();
                glReadPixels(0, 0, width, height, 0x1908, 0x1401, pin.AddrOfPinnedObject());
                File.WriteAllBytes(file + ".spray-background.rgba", readback);
                // Preserve water RGB and the depth test, and accumulate spray alpha from zero.
                glColorMask(0, 0, 0, 1);
                glClear(0x4000);
                glColorMask(1, 1, 1, 1);
                glBlendFuncSeparate(0x0302, 0x0303, 1, 0x0303);
                renderSpray(true);
                glReadPixels(0, 0, width, height, 0x1908, 0x1401, pin.AddrOfPinnedObject());
                File.WriteAllBytes(file + ".spray-visible.rgba", readback);
            } finally {
                pin.Free();
                glBlendFunc(0x0302, 0x0303);
                glViewport(0, 0, Width, Height);
                glClearColor(8.0f / 255, 8.0f / 255, 8.0f / 255, 1);
            }
            Check(glGetError() == 0, "spray visibility readback failed");
        }
        if (data.ContainsKey("lakeSamples")) {
            var lakeSamples = Floats(data["lakeSamples"]);
            var plane = data.ContainsKey("3uLakePlane") ? Floats(data["3uLakePlane"]) : null;
            if (plane != null) {
                glUseProgram(surface);
                glUniform3fv(glGetUniformLocation(surface, "uLakePlane"), 1, new[] { plane[0], plane[1], 0f });
                glClear(0x4100);
                renderSurface();
            }
            for (int i = 0; i < lakeSamples.Length; i += 3) {
                int x = (int)lakeSamples[i + 1], y = (int)lakeSamples[i + 2];
                var colour = Pixel(pixels, x, y);
                var skyOnly = plane != null ? ReadPixel(x, y) : colour;
                Console.WriteLine("  Lake profile {0}, pixel ({1}, {2}) RGB [{3}], sky only [{4}]",
                    lakeSamples[i], x, y, String.Join(",", colour), String.Join(",", skyOnly));
            }
        }
        if (data.ContainsKey("atlasSeamRow")) {
            int row = (int)Floats(data["atlasSeamRow"])[0], x = Width / 2;
            Check(row >= 40 && row < Height - 40, "the synthetic atlas edge must be visible");
            int delta = 0;
            for (int y = row - 12; y <= row + 12; y++) {
                int i = (y * Width + x) * 4;
                delta = Math.Max(delta, ChannelDelta(pixels, i, pixels, i - Width * 4));
            }
            Console.WriteLine("Atlas edge RGB [{0}] -> [{1}], largest nearby step {2}/255; outside [{3}]",
                String.Join(",", Pixel(pixels, x, row - 1)), String.Join(",", Pixel(pixels, x, row)),
                delta, String.Join(",", Pixel(pixels, x, row + 40)));
            if (file.EndsWith("-after.bin", StringComparison.Ordinal)) {
                Check(delta <= 4, "the optical profile must blend across the missing atlas page");
                Check(ChannelDelta(pixels, ((row - 40) * Width + x) * 4,
                    pixels, ((row + 40) * Width + x) * 4) > 5, "the mapped profile must still affect the colour");
            }
        }
        int covered = 0;
        for (int i = 0; i < pixels.Length; i += 4)
            if (pixels[i + 3] != 0 && (pixels[i] != 8 || pixels[i + 1] != 8 || pixels[i + 2] != 8)) covered++;
        Check(data.ContainsKey("stormProbe") || covered > Width * Height / 100,
            file + ": ocean covered less than 1% of the viewport");
        Console.WriteLine("Coverage {0:P1}", (double)covered / (Width * Height));
        if (hasFloor) {
            int row = (int)Floats(data["floorProbeRow"])[0], x = Width / 2;
            var combined = Pixel(pixels, x, row);
            glClearColor(170 / 255.0f, 145 / 255.0f, 113 / 255.0f, 1);
            glClear(0x4100);
            int[] sky = ReadPixel(x, row);
            renderFloor();
            int[] floorOnly = ReadPixel(x, row);
            glClear(0x4100);
            renderSurface();
            int[] surfaceOnly = ReadPixel(x, row);
            glClearColor(8.0f / 255, 8.0f / 255, 8.0f / 255, 1);
            Check(floorOnly[2] > floorOnly[0], "the underlay must cover the background with marine colour");
            Check(combined.SequenceEqual(surfaceOnly), "the opaque surface must hide the underlay");
            Console.WriteLine("Offshore RGB: background [{0}], floor [{1}], surface with floor [{2}], surface alone [{3}]",
                String.Join(",", sky), String.Join(",", floorOnly), String.Join(",", combined), String.Join(",", surfaceOnly));
            glDeleteBuffers(3, new[] { floorPositions, floorSpacing, floorIndices });
        }
        if (data.ContainsKey("probeRows")) {
            var rows = Floats(data["probeRows"]);
            int horizon = (int)Math.Floor(rows[0]), seam = (int)Math.Floor(rows[1]);
            Func<int, int[]> pixel = row => Pixel(pixels, Width / 2, row);
            int[] near = pixel(seam - 1), far = pixel(seam + 1), belowHorizon = pixel(horizon - 1);
            Console.WriteLine("Foz band RGB near [{0}] far [{1}] just below horizon [{2}]",
                String.Join(",", near), String.Join(",", far), String.Join(",", belowHorizon));
            if (data.ContainsKey("refIndices")) {
                Check(!belowHorizon.All(value => value == 8), "projective horizon missed a below-horizon pixel");
                uint refIndices = Upload(IndexBuffer, data["refIndices"]);
                uint refPositions = Upload(ArrayBuffer, data["refPositions"]);
                uint refSpacing = Upload(ArrayBuffer, data["refSpacing"]);
                glClear(0x4100);
                glUseProgram(surface);
                Attribute(surface, refPositions, "position", 3);
                Attribute(surface, refSpacing, "aSpacing", 1);
                glDrawElements(4, data["refIndices"].Length / 4, 0x1405, IntPtr.Zero);
                var reference = new byte[pixels.Length];
                var buffer = GCHandle.Alloc(reference, GCHandleType.Pinned);
                try { glReadPixels(0, 0, Width, Height, 0x1908, 0x1401, buffer.AddrOfPinnedObject()); }
                finally { buffer.Free(); }
                int difference = 0;
                for (int x = Width / 4; x <= Width * 3 / 4; x += 16) {
                    for (int row = seam - 2; row <= seam + 2; row++) {
                        int delta = Pixel(pixels, x, row).Zip(Pixel(reference, x, row), (a, b) => Math.Abs(a - b)).Max();
                        difference = Math.Max(difference, delta);
                    }
                }
                Console.WriteLine("Horizon ring vs finite continuation, largest matching-pixel RGB difference: {0}/255", difference);
                Check(difference <= 1, "horizon ring does not shade like the finite continuation");
                glDeleteBuffers(3, new[] { refIndices, refPositions, refSpacing });
            }
        }
        glGetIntegerv(GpuDisjoint, out disjoint);
        Check(disjoint == 0, file + ": disjoint GPU timings");
        var results = new double[Samples];
        for (int i = 0; i < queries.Length; i++) {
            ulong ns;
            read(queries[i], QueryResult, out ns);
            results[i] = ns / 1e6;
            delete(1, ref queries[i]);
        }
        uint error = glGetError();
        Check(error == 0, file + ": GL error 0x" + error.ToString("X"));
        glDeleteTextures(textures.Length, textures);
        glDeleteBuffers(6, new[] { positions, spacing, indices, particles, water, stormParticles });
        Array.Sort(results);
        return results;
    }

    static int[] Pixel(byte[] pixels, int x, int row)
    {
        int i = (row * Width + x) * 4;
        return new[] { (int)pixels[i], (int)pixels[i + 1], (int)pixels[i + 2] };
    }

    static int ChannelDelta(byte[] a, int i, byte[] b, int j)
    {
        return Math.Max(Math.Abs(a[i] - b[j]), Math.Max(Math.Abs(a[i + 1] - b[j + 1]), Math.Abs(a[i + 2] - b[j + 2])));
    }

    static uint[] RenderAtmosphere(uint[] programs, uint sceneFrame, Dictionary<string, byte[]> data)
    {
        const uint framebufferTarget = 0x8D40, color = 0x8CE0;
        uint frame;
        glGenFramebuffers(1, out frame);
        glBindFramebuffer(framebufferTarget, frame);
        glDisable(0x0B71);
        int[] widths = { 256, 32, 192, 256 }, heights = { 64, 32, 108, 32 };
        int[] slots = { 6, 7, 5, 4 };
        var textures = new uint[programs.Length];
        for (int i = 0; i < programs.Length; i++) {
            uint program = programs[i], slot = (uint)slots[i];
            int width = widths[i], height = heights[i];
            glActiveTexture(0x84C0 + slot);
            glGenTextures(1, out textures[i]);
            glBindTexture(Texture2D, textures[i]);
            glTexParameteri(Texture2D, 0x2801, 0x2601);
            glTexParameteri(Texture2D, 0x2800, 0x2601);
            glTexParameteri(Texture2D, 0x2802, 0x812F);
            glTexParameteri(Texture2D, 0x2803, 0x812F);
            glTexImage2D(Texture2D, 0, 0x881A, width, height, 0, 0x1908, 0x140B, null);
            glFramebufferTexture2D(framebufferTarget, color, Texture2D, textures[i], 0);
            Check(glCheckFramebufferStatus(framebufferTarget) == 0x8CD5, "incomplete atmosphere framebuffer");
            glUseProgram(program);
            glUniform1i(glGetUniformLocation(program, "tTransmittance"), slots[0]);
            glUniform1i(glGetUniformLocation(program, "tSkyMulti"), slots[1]);
            glUniform3fv(glGetUniformLocation(program, "uSunDir"), 1, Floats(data["3uSunDir"]));
            glUniform1fv(glGetUniformLocation(program, "skyHaze"), 1, Floats(data["skyHaze"]));
            glUniform1fv(glGetUniformLocation(program, "skyObserver"), 1, Floats(data["skyObserver"]));
            glViewport(0, 0, width, height);
            glDrawArrays(4, 0, 3);
        }
        glBindFramebuffer(framebufferTarget, sceneFrame);
        glDeleteFramebuffers(1, ref frame);
        glEnable(0x0B71);
        glViewport(0, 0, Width, Height);
        return textures;
    }

    static void TraceReflection(uint surface, Action render, float[] trace)
    {
        var pixels = new byte[Width * Height * 4];
        var pin = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        int location = glGetUniformLocation(surface, "oProbeTerm");
        try {
            foreach (var term in new[] { 0, 5, 7, 11, 12 }) {
                glUseProgram(surface);
                glUniform1i(location, term);
                glClear(0x4100);
                render();
                glReadPixels(0, 0, Width, Height, 0x1908, 0x1401, pin.AddrOfPinnedObject());
                double squared = 0;
                int count = 0;
                for (int y = 0; y < Height; y++) {
                    if (trace[y * 4] < 100 || trace[y * 4] > 420) continue;
                    for (int x = Width / 3; x < Width * 2 / 3; x++) {
                        int p = (y * Width + x) * 4 + 1;
                        double difference = pixels[p - 8] + pixels[p + 8] - 2 * pixels[p];
                        squared += difference * difference;
                        count++;
                    }
                }
                Check(count > 0, "missing reflection strip");
                Console.WriteLine("Cape reflection {0}: RMS 2px green second difference {1:F4}, {2} samples",
                    term, Math.Sqrt(squared / count), count);
            }
        } finally {
            pin.Free();
            glUseProgram(surface);
            glUniform1i(location, 0);
        }
    }

    static void TraceShoal(uint surface, Action render)
    {
        var pixels = new byte[Width * Height * 4];
        var shore = new List<int>();
        var pin = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        int location = glGetUniformLocation(surface, "oProbeTerm");
        glClearColor(0, 0, 0, 0);
        try {
            foreach (int term in new[] { 13, 0, 4, 5, 7, 8, 9 }) {
                glUseProgram(surface);
                glUniform1i(location, term);
                glClear(0x4100);
                render();
                glReadPixels(0, 0, Width, Height, 0x1908, 0x1401, pin.AddrOfPinnedObject());
                if (term == 13) {
                    for (int y = 0; y < Height / 2; y += 2)
                        for (int x = 0; x < Width; x += 2) {
                            int i = 4 * (y * Width + x);
                            if (pixels[i + 3] != 0 && pixels[i] >= 5 && pixels[i] <= 24) shore.Add(i);
                        }
                    Check(shore.Count > 10, "Arrabida shallow water missing from foreground");
                    Console.WriteLine("Arrabida shoal: {0} foreground samples at about 1.3-6.1 m optical depth", shore.Count);
                    continue;
                }
                var colour = Enumerable.Range(0, 3).Select(c => shore.Average(i => (double)pixels[i + c])).ToArray();
                double cyan = shore.Average(i => (pixels[i + 1] + pixels[i + 2]) * 0.5 - pixels[i]);
                Console.WriteLine("  term {0}: mean RGB [{1:F2}, {2:F2}, {3:F2}], cyan excess {4:F2}/255",
                    term, colour[0], colour[1], colour[2], cyan);
            }
        } finally {
            pin.Free();
            glUseProgram(surface);
            glUniform1i(location, 0);
            glClearColor(8.0f / 255, 8.0f / 255, 8.0f / 255, 1);
        }
    }

    static void TraceSurface(uint surface, Action render, float[] trace)
    {
        string[] names = { "full", "occupancy", "coast", "region", "depth", "foam", "roughness",
            "reflection", "absorption", "air", "facing" };
        string[] sources = { "implicit sea", "404 sea", "baked" };
        int[] ranges = { 50, 100, 200, 400, 700, 1000, 1500, 2500, 5000, 10000, 30000 };
        byte[] baseline = null;
        var pixels = new byte[Width * Height * 4];
        var pin = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        glClearColor(170 / 255.0f, 145 / 255.0f, 113 / 255.0f, 0);
        int location = glGetUniformLocation(surface, "oProbeTerm");
        try {
            for (int term = 0; term < names.Length; term++) {
                glUseProgram(surface);
                glUniform1i(location, term);
                glClear(0x4100);
                render();
                glReadPixels(0, 0, Width, Height, 0x1908, 0x1401, pin.AddrOfPinnedObject());
                if (term == 0) baseline = (byte[])pixels.Clone();
                int nearDelta = 0, farDelta = 0, farJump = 0, offshoreDelta = 0, missing = 0, back = 0;
                int target = 0;
                for (int row = 1; row < Height; row++) {
                    float range = trace[4 * row];
                    if (range < 0 || trace[4 * row + 2] == 0) continue;
                    int i = (row * Width + Width / 2) * 4;
                    int delta = ChannelDelta(baseline, i, pixels, i);
                    if (range < 1500) nearDelta = Math.Max(nearDelta, delta);
                    else {
                        farDelta = Math.Max(farDelta, delta);
                        int j = i - Width * 4;
                        if (trace[4 * (row - 1)] >= 1500 && pixels[i + 3] != 0 && pixels[j + 3] != 0)
                            farJump = Math.Max(farJump, ChannelDelta(pixels, j, pixels, i));
                        if (pixels[i + 3] == 0) missing++;
                        else if (term == 10 && pixels[i] == 255) back++;
                        if (range < 12000) {
                            for (int x = Width / 8; x < Width * 7 / 8; x += 2) {
                                int k = (row * Width + x) * 4;
                                if (pixels[k + 3] != 0 && baseline[k + 3] != 0)
                                    offshoreDelta = Math.Max(offshoreDelta, ChannelDelta(pixels, k, baseline, k));
                            }
                        }
                    }
                    if (term != 0) continue;
                    if (target < ranges.Length && range >= ranges[target] && pixels[i + 3] != 0) {
                        Console.WriteLine("  {0:F0} m RGB [{1}]", range, String.Join(",", Pixel(pixels, Width / 2, row)));
                        while (target < ranges.Length && range >= ranges[target]) target++;
                    }
                    int source = (int)trace[4 * row + 3], previous = (int)trace[4 * (row - 1) + 3];
                    bool boundary = trace[4 * (row - 1)] > 0 &&
                        (source != previous || trace[4 * row + 1] != trace[4 * (row - 1) + 1] ||
                        (range > 1500 && ChannelDelta(pixels, i, pixels, i - Width * 4) >= 5));
                    if (boundary && range >= 90) {
                        var a = Pixel(pixels, Width / 2, row - 1);
                        var b = Pixel(pixels, Width / 2, row);
                        Console.WriteLine("  {0:F0} to {1:F0} m ({2} {3} m to {4} {5} m): [{6}] -> [{7}]",
                            trace[4 * (row - 1)], range,
                            sources[previous], trace[4 * (row - 1) + 1], sources[source], trace[4 * row + 1],
                            String.Join(",", a), String.Join(",", b));
                    }
                }
                Console.WriteLine("  {0,-10} max delta vs full near/far: {1}/{2}; far RGB jump {3}; missing/back rows {4}/{5}; offshore strip delta {6}",
                    names[term], nearDelta, farDelta, farJump, missing, back, offshoreDelta);
            }
        } finally {
            pin.Free();
            glUseProgram(surface);
            glUniform1i(location, 0);
            glClearColor(8.0f / 255, 8.0f / 255, 8.0f / 255, 1);
        }
    }

    static int[] ReadPixel(int x, int row)
    {
        var pixel = new byte[4];
        var buffer = GCHandle.Alloc(pixel, GCHandleType.Pinned);
        try { glReadPixels(x, row, 1, 1, 0x1908, 0x1401, buffer.AddrOfPinnedObject()); }
        finally { buffer.Free(); }
        return Pixel(pixel, 0, 0);
    }

    static double DecodeTerm(byte value)
    {
        return (Math.Pow(2, 9.0 * value / 255.0) - 1) / 80.0;
    }

    static void TraceEstuary(uint surface, Action render, float[] trace, bool all, bool inland, float[] plumeSamples,
        bool river, bool expectPlanar)
    {
        var columns = new byte[inland ? 1 : river ? 5 : 4][];
        int location = glGetUniformLocation(surface, "oProbeTerm");
        glClearColor(0, 0, 0, 0);
        try {
            for (int pass = 0; pass < columns.Length; pass++) {
                glUseProgram(surface);
                glUniform1i(location, pass == 0 ? 0 : 10 + pass);
                glClear(0x4100);
                render();
                var pixels = new byte[Height * 4];
                var buffer = GCHandle.Alloc(pixels, GCHandleType.Pinned);
                try { glReadPixels(Width / 2, 0, 1, Height, 0x1908, 0x1401, buffer.AddrOfPinnedObject()); }
                finally { buffer.Free(); }
                columns[pass] = pixels;
                if (pass == 2 && plumeSamples != null) {
                    for (int i = 0; i < plumeSamples.Length; i += 4) {
                        int x = (int)plumeSamples[i + 2], y = (int)plumeSamples[i + 3];
                        Check(x >= 0 && x < Width && y >= 0 && y < Height, "plume sample is outside the viewport");
                        Console.WriteLine(String.Format(CultureInfo.InvariantCulture, "  plume {0:F0},{1:F0} tidal={2:F3}",
                            plumeSamples[i], plumeSamples[i + 1], ReadPixel(x, y)[2] / 255.0));
                    }
                }
            }
            int[] targets = river ? new[] { 18, 30, 45, 50, 65, 85, 120, 160, 200, 240, 300 } :
                new[] { 30, 50, 100, 200, 400, 700, 1000, 1500, 2500, 5000, 10000, 30000 };
            int next = 0, wet = 0, drawn = 0, farWet = 0, farDrawn = 0;
            double nearY = 0, farY = 0, planarY = 0;
            int nearSamples = 0, farSamples = 0;
            Console.WriteLine(inland ? "  row,rangeM,tileM,rgb" : river ?
                "  row,rangeM,tileM,rgb,bodyY,skyReflectionY,planarY,glitterY,Fresnel,waterY,finalY" :
                "  row,rangeM,tileM,rgb,scatterY,reflectionY,glitterY,Fresnel,transmission,tidal,skyY,waterY,finalY");
            for (int row = 0; row < Height; row++) {
                int i = row * 4;
                float range = trace[i];
                if (range <= 0 || trace[i + 2] == 0) continue;
                wet++;
                if (range > 1500) farWet++;
                if (columns[0][i + 3] == 0) continue;
                drawn++;
                if (range > 1500) farDrawn++;
                if (river) {
                    if (range >= 20 && range <= 25) { nearY += DecodeTerm(columns[3][i + 1]); nearSamples++; }
                    if (range >= 43 && range <= 50) { farY += DecodeTerm(columns[3][i + 1]); farSamples++; }
                    if (range >= 43 && range <= 50) planarY = Math.Max(planarY, DecodeTerm(columns[4][i]));
                }
                if (!all && (next == targets.Length || range < targets[next])) continue;
                while (next < targets.Length && range >= targets[next]) next++;
                if (inland) {
                    Console.WriteLine("  {0},{1:F0},{2:F0},{3}/{4}/{5}", row, range, trace[i + 1],
                        columns[0][i], columns[0][i + 1], columns[0][i + 2]);
                    continue;
                }
                if (river) {
                    Console.WriteLine(String.Format(CultureInfo.InvariantCulture,
                        "  {0},{1:F0},{2:F0},{3}/{4}/{5},{6:F5},{7:F5},{8:F5},{9:F5},{10:F3},{11:F5},{12:F5}",
                        row, range, trace[i + 1], columns[0][i], columns[0][i + 1], columns[0][i + 2],
                        DecodeTerm(columns[1][i]), DecodeTerm(columns[4][i + 1]), DecodeTerm(columns[4][i]),
                        DecodeTerm(columns[1][i + 2]), columns[2][i] / 255.0,
                        DecodeTerm(columns[3][i + 1]), DecodeTerm(columns[4][i + 2])));
                    continue;
                }
                Console.WriteLine(String.Format(CultureInfo.InvariantCulture,
                    "  {0},{1:F0},{2:F0},{3}/{4}/{5},{6:F5},{7:F5},{8:F5},{9:F3},{10:F3},{11:F3},{12:F5},{13:F5},{14:F5}",
                    row, range, trace[i + 1], columns[0][i], columns[0][i + 1], columns[0][i + 2],
                    DecodeTerm(columns[1][i]), DecodeTerm(columns[1][i + 1]), DecodeTerm(columns[1][i + 2]),
                    columns[2][i] / 255.0, columns[2][i + 1] / 255.0, columns[2][i + 2] / 255.0,
                    DecodeTerm(columns[3][i]), DecodeTerm(columns[3][i + 1]), DecodeTerm(columns[3][i + 2])));
            }
            if (river) {
                double nearMean = nearY / Math.Max(1, nearSamples), farMean = farY / Math.Max(1, farSamples);
                Console.WriteLine("  water luminance near {0:F5} ({1} px), far {2:F5} ({3} px), max far planar {4:F5}",
                    nearMean, nearSamples, farMean, farSamples, planarY);
                if (expectPlanar) {
                    Check(nearSamples > 0 && farSamples > 0 && farMean > nearMean * 1.12,
                        "the river must brighten towards the far bank in the controlled planar fixture");
                    Check(planarY > 0.02, "the river must retain planar radiance at grazing incidence");
                }
            }
            if (inland) Console.WriteLine("  ground-water rows drawn {0}", drawn);
            else Console.WriteLine("  wet rows covered {0}/{1}; beyond 1.5 km {2}/{3}", drawn, wet, farDrawn, farWet);
        } finally {
            glUseProgram(surface);
            glUniform1i(location, 0);
            glClearColor(8.0f / 255, 8.0f / 255, 8.0f / 255, 1);
        }
    }

    static void HorizonContinuity(string directory)
    {
        uint sky = Program(Path.Combine(directory, "horizon-sky-reference"));
        uint sea = Program(Path.Combine(directory, "horizon-sea-limit"));
        var lut = new byte[8 * 4];
        for (int i = 0; i < 8; i++) {
            lut[4 * i] = (byte)(18 + i * 4);
            lut[4 * i + 1] = (byte)(21 + i * 5);
            lut[4 * i + 2] = (byte)(22 + i * 6);
            lut[4 * i + 3] = 220;
        }
        uint texture = Texture(Texture2D, 5, 1, 8, lut, false);
        glDisable(0x0B71);
        foreach (float height in new[] { 0f, 100f, 1250f }) {
            var outputs = new[] { new byte[128], new byte[128] };
            foreach (uint program in new[] { sky, sea }) {
                glUseProgram(program);
                glUniform1i(glGetUniformLocation(program, "skyShapeNoise"), 9);
                glUniform1i(glGetUniformLocation(program, program == sky ? "tSkyView" : "tWaterSkyView"), 5);
                var values = new Dictionary<string, float> {
                    { "probeHeight", height }, { "skyObserver", height * 0.001f }, { "uWaterSkyView", 1f },
                    { "uFogDensity", 0.00028f }, { "uSkyFogHeight", 420f }, { "oFogHeight", 420f }
                };
                foreach (var value in values)
                    glUniform1fv(glGetUniformLocation(program, value.Key), 1, new[] { value.Value });
                glUniform3fv(glGetUniformLocation(program, "uSunDir"), 1, new[] { 0f, 0.8f, 0.6f });
                glUniform3fv(glGetUniformLocation(program, "uFogColor"), 1, new[] { 0.42f, 0.52f, 0.63f });
                glClear(0x4000);
                glDrawArrays(0x0004, 0, 3);
                byte[] output = outputs[program == sky ? 0 : 1];
                var pin = GCHandle.Alloc(output, GCHandleType.Pinned);
                try { glReadPixels(Width / 2 - 16, Height / 2, 32, 1, 0x1908, 0x1401, pin.AddrOfPinnedObject()); }
                finally { pin.Free(); }
                Check(output[0] > 16 && output[1] > 16, "horizon probe did not draw");
            }
            int maximum = outputs[0].Zip(outputs[1], (a, b) => Math.Abs(a - b)).Max();
            Console.WriteLine("horizon {0} m: maximum RGB difference {1}/255 across 32 samples", height, maximum);
            Check(maximum <= 1, "horizon ocean and sky radiance differ by more than one code value");
        }
        glEnable(0x0B71);
        glDeleteTextures(1, new[] { texture });
        glDeleteProgram(sky);
        glDeleteProgram(sea);
    }

    static void HorizonCoverage(string directory)
    {
        string fixture = Path.Combine(directory, "floor-height.raw");
        if (!File.Exists(fixture)) return;
        var empty = new byte[128 * 128 * 4];
        var textures = new[] { Texture(Texture2D, 0, 32, 128, empty, false),
            Texture(TextureArray, 1, 128, 128, empty, false),
            Texture(TextureArray, 9, 130, 130, new byte[130 * 130 * 4], false) };
        string[] names = { "surface", "floor" };
        var buffers = new uint[2, 3];
        var counts = new int[2];
        for (int i = 0; i < names.Length; i++) {
            string path = Path.Combine(directory, names[i]);
            buffers[i, 0] = Upload(ArrayBuffer, File.ReadAllBytes(path + "-positions.raw"));
            buffers[i, 1] = Upload(ArrayBuffer, File.ReadAllBytes(path + "-spacing.raw"));
            byte[] indices = File.ReadAllBytes(path + "-indices.raw");
            buffers[i, 2] = Upload(IndexBuffer, indices);
            counts[i] = indices.Length / 4;
        }
        float floor = Floats(File.ReadAllBytes(fixture))[0];
        for (int log = 0; log < 2; log++) {
            var programs = names.Select(name => Program(Path.Combine(directory, "coverage-" + name + "-" + log))).ToArray();
            int misses = 0, floorWins = 0, controls = 0, horizonErrors = 0;
            foreach (float height in new[] { 2f, 10f, 40f, 95f, 240f, 600f, 1250f, 2000f, 3000f })
            foreach (float pitch in new[] { -0.6f, -0.5f, -0.43f, -0.3f, -0.2f, -0.1f, 0f, 0.1f }) {
                bool fanal = height == 1250f && pitch == -0.43f;
                int w = fanal ? 1280 : 256, h = fanal ? 720 : 144;
                glViewport(0, 0, w, h);
                float s = (float)Math.Sin(pitch), c = (float)Math.Cos(pitch);
                float f = 1f / (float)Math.Tan(67 * Math.PI / 360);
                float near = 0.1f, far = 125000f;
                float a = (near + far) / (near - far), b = 2f * far * near / (near - far);
                var eye = new[] { 1341.2f, height, -1482.3f };
                var view = new[] { 1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0,
                    -eye[0], -c * height - s * eye[2], s * height - c * eye[2], 1 };
                var projection = new[] { f * h / w, 0, 0, 0, 0, f, 0, 0, 0, 0, a, -1, 0, 0, b, 0 };
                Action<int> draw = i => {
                    uint program = programs[i];
                    glUseProgram(program);
                    glUniform1i(glGetUniformLocation(program, "oCoastPages"), 1);
                    glUniform1i(glGetUniformLocation(program, "oCoastShore"), 9);
                    glUniform4fv(glGetUniformLocation(program, "oWaveA"), 8,
                        Enumerable.Range(0, 8).SelectMany(_ => new[] { 1f, 0f, 0.1f, 0f }).ToArray());
                    glUniform2fv(glGetUniformLocation(program, "oDepthProjection"), 1, new[] { a, b });
                    glUniform3fv(glGetUniformLocation(program, "cameraPosition"), 1, eye);
                    glUniformMatrix4fv(glGetUniformLocation(program, "viewMatrix"), 1, 0, view);
                    glUniformMatrix4fv(glGetUniformLocation(program, "projectionMatrix"), 1, 0, projection);
                    glUniformMatrix4fv(glGetUniformLocation(program, "modelMatrix"), 1, 0,
                        new[] { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1340, i == 0 ? 0 : floor, -1482.5f, 1 });
                    glDepthFunc(i == 0 ? 0x0203u : 0x0201u);
                    Attribute(program, buffers[i, 0], "position", 3);
                    Attribute(program, buffers[i, 1], "aSpacing", 1);
                    glBindBuffer(IndexBuffer, buffers[i, 2]);
                    glDrawElements(4, counts[i], 0x1405, IntPtr.Zero);
                };
                byte[] surface = new byte[w * h * 4], seabed = new byte[surface.Length], combined = new byte[surface.Length];
                Action<byte[]> read = target => {
                    var pin = GCHandle.Alloc(target, GCHandleType.Pinned);
                    try { glReadPixels(0, 0, w, h, 0x1908, 0x1401, pin.AddrOfPinnedObject()); }
                    finally { pin.Free(); }
                };
                glClear(0x4100);
                draw(0);
                read(surface);
                glClear(0x4100);
                draw(1);
                read(seabed);
                glClear(0x4100);
                draw(0);
                draw(1);
                read(combined);
                int cameraMisses = 0, cameraWins = 0;
                double dip = -Math.Sqrt(height * (2 * 6360000.0 + height)) / (6360000 + height);
                for (int p = 0; p < surface.Length; p += 4) {
                    int column = p / 4 % w, row = p / 4 / w;
                    double x = ((column + 0.5) * 2 / w - 1) / projection[0];
                    double y = ((row + 0.5) * 2 / h - 1) / f;
                    double elevation = (s + c * y) / Math.Sqrt(1 + x * x + y * y);
                    // Fixed-point raster interpolation can move the tangent
                    // by a small fraction of a pixel across large triangles.
                    if (Math.Abs(elevation - dip) > 1e-5 && (surface[p] == 255) != (elevation < dip)) {
                        if (horizonErrors < 10) Console.WriteLine("horizon mismatch h={0} pitch={1} px={2},{3} offset={4:E} surface={5}",
                            height, pitch, column, row, elevation - dip, surface[p] == 255);
                        horizonErrors++;
                    }
                    if (seabed[p + 1] != 255) continue;
                    controls++;
                    if (surface[p] != 255) cameraMisses++;
                    else if (combined[p] != 255) cameraWins++;
                }
                if (fanal || cameraMisses + cameraWins > 0) Console.WriteLine(
                    "Horizon coverage h={0} pitch={1} log={2}: {3} missing surface pixels, {4} floor depth wins",
                    height, pitch, log, cameraMisses, cameraWins);
                misses += cameraMisses;
                floorWins += cameraWins;
            }
            Check(glGetError() == 0, "horizon coverage GL error");
            Console.WriteLine("Horizon coverage log={0}: {1} floor pixels, {2} missing surface, {3} floor depth wins, {4} horizon errors",
                log, controls, misses, floorWins, horizonErrors);
            Check(controls > 0 && misses == 0 && floorWins == 0 && horizonErrors == 0,
                "surface must fill the curved horizon and occlude the visible seabed");
            foreach (uint program in programs) glDeleteProgram(program);
        }
        glDeleteBuffers(buffers.Length, buffers.Cast<uint>().ToArray());
        glDeleteTextures(textures.Length, textures);
        glViewport(0, 0, Width, Height);
        glDepthFunc(0x0203);
    }

    static void StraightSurf(string directory)
    {
        string path = Path.Combine(directory, "straight-surf");
        if (!File.Exists(path + ".vert.glsl")) return;
        const int width = 1200, rowsPerProfile = 60, profiles = 4;
        var pixels = new byte[width * rowsPerProfile * profiles * 4];
        uint program = Program(path);
        glUseProgram(program);
        glViewport(0, 0, width, rowsPerProfile * profiles);
        glDisable(0x0B71);
        glDrawArrays(4, 0, 3);
        var pin = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        try { glReadPixels(0, 0, width, rowsPerProfile * profiles, 0x1908, 0x1401, pin.AddrOfPinnedObject()); }
        finally { pin.Free(); }
        glUniform2fv(glGetUniformLocation(program, "oOrigin"), 1, new[] { -94600f, 138500f });
        glDrawArrays(4, 0, 3);
        var rebased = new byte[pixels.Length];
        pin = GCHandle.Alloc(rebased, GCHandleType.Pinned);
        try { glReadPixels(0, 0, width, rowsPerProfile * profiles, 0x1908, 0x1401, pin.AddrOfPinnedObject()); }
        finally { pin.Free(); }
        Check(pixels.SequenceEqual(rebased), "zone-metric surf changed when recentering the floating origin");
        glDeleteProgram(program);
        glEnable(0x0B71);
        glViewport(0, 0, Width, Height);
        Check(glGetError() == 0 && pixels[3] == 255, "straight surf draw failed");
        bool breaks = true, preserves = true, calm = true;
        int changedToe = 0, changedCliffOffshore = 0;
        for (int profile = 0; profile < profiles; profile++) {
            var mean = new double[3];
            var variance = new double[2];
            var longest = new int[2];
            for (int row = profile * rowsPerProfile; row < (profile + 1) * rowsPerProfile; row++) {
                var run = new int[2];
                var rowSum = new double[2];
                var rowSquare = new double[2];
                for (int x = 0; x < width; x++) {
                    int pixel = 4 * (row * width + x);
                    if (profile == 3 && pixels[pixel] != pixels[pixel + 3]) {
                        if (row % rowsPerProfile < 24) changedToe++;
                        else changedCliffOffshore++;
                    }
                    for (int channel = 0; channel < mean.Length; channel++) {
                        double intensity = pixels[pixel + channel] / 255.0;
                        mean[channel] += intensity;
                        if (channel == 2) continue;
                        rowSum[channel] += intensity;
                        rowSquare[channel] += intensity * intensity;
                        run[channel] = intensity > 0.5 ? run[channel] + 1 : 0;
                        longest[channel] = Math.Max(longest[channel], run[channel]);
                    }
                }
                for (int channel = 0; channel < variance.Length; channel++)
                    variance[channel] += rowSquare[channel] / width - Math.Pow(rowSum[channel] / width, 2);
            }
            int samples = width * rowsPerProfile;
            for (int channel = 0; channel < mean.Length; channel++) mean[channel] /= samples;
            var cv = variance.Select((value, i) => Math.Sqrt(value / rowsPerProfile) / mean[i]).ToArray();
            Console.WriteLine("Straight surf {0}: {1} samples, mean {2:F4} -> {3:F4}, CV {4:F3} -> {5:F3}, longest >0.5 {6:F2} -> {7:F2} m, low swell {8:F4}",
                profile, samples, mean[1], mean[0], cv[1], cv[0], longest[1] * 0.25, longest[0] * 0.25, mean[2]);
            breaks &= cv[0] > 0.65 && longest[0] * 0.25 < 25.0 && longest[0] > 0;
            if (profile < 3) preserves &= Math.Abs(mean[0] / mean[1] - 1.0) < 0.25;
            calm &= mean[2] < 0.08 * mean[0];
        }
        Check(breaks, "straight coast should contain short, bright foam sets");
        Check(preserves, "straight coast should preserve mean foam");
        Check(calm, "low swell should leave calm gaps");
        Check(changedToe == 0 && changedCliffOffshore > 1000, "cliff packets must change offshore foam and preserve the toe");
        Console.WriteLine("Cliff foam: {0} toe samples and {1} offshore samples changed", changedToe, changedCliffOffshore);
    }

    static void WindFoam(string path)
    {
        const int size = 1024;
        var pixels = new byte[size * size * 4];
        uint program = Program(path);
        glUseProgram(program);
        uint foam = 0;
        if (File.Exists(path + ".foam")) {
            foam = Texture(Texture2D, 2, 128, 128, File.ReadAllBytes(path + ".foam"), true);
            glUniform1i(glGetUniformLocation(program, "oFoamPattern"), 2);
        }
        glViewport(0, 0, size, size);
        glDisable(0x0B71);
        var pin = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        try {
            glDrawArrays(4, 0, 3);
            glReadPixels(0, 0, size, size, 0x1908, 0x1401, pin.AddrOfPinnedObject());
        } finally {
            pin.Free();
            if (foam != 0) glDeleteTextures(1, new[] { foam });
            glDeleteProgram(program);
            glEnable(0x0B71);
            glViewport(0, 0, Width, Height);
        }
        Check(glGetError() == 0, "wind foam draw failed: " + path);
        File.WriteAllBytes(path + ".rgba", pixels);
    }

    public static void Run(string angle, string directory, bool benchmark)
    {
        Check(SetDllDirectory(angle), "SetDllDirectory");
        IntPtr display = eglGetDisplay(IntPtr.Zero), config = IntPtr.Zero;
        int major, minor, count;
        Check(display != IntPtr.Zero && eglInitialize(display, out major, out minor) != 0, "eglInitialize");
        try {
            Check(eglBindAPI(0x30A0) != 0 && eglChooseConfig(display,
                new[] { 0x3033, 1, 0x3040, 0x40, 0x3024, 8, 0x3023, 8, 0x3022, 8, 0x3021, 8, 0x3025, 24, 0x3038 },
                out config, 1, out count) != 0 && count > 0, "eglChooseConfig");
            IntPtr target = eglCreatePbufferSurface(display, config, new[] { 0x3057, Width, 0x3056, Height, 0x3038 });
            IntPtr context = eglCreateContext(display, config, IntPtr.Zero, new[] { 0x3098, 3, 0x3038 });
            Check(target != IntPtr.Zero && context != IntPtr.Zero && eglMakeCurrent(display, target, target, context) != 0,
                "initializing the ANGLE benchmark framebuffer");
            Console.WriteLine(Marshal.PtrToStringAnsi(glGetString(0x1F01)));
            Check(!benchmark || Marshal.PtrToStringAnsi(glGetString(0x1F03)).Split(' ').Contains("GL_EXT_disjoint_timer_query"),
                "ANGLE does not expose GL_EXT_disjoint_timer_query");
            const uint frameTarget = 0x8D40, bufferTarget = 0x8D41;
            uint frame;
            glGenFramebuffers(1, out frame);
            glBindFramebuffer(frameTarget, frame);
            foreach (var attachment in new[] { new uint[] { 0x8CE0, 0x8058 }, new uint[] { 0x8D00, 0x81A6 } }) {
                uint buffer;
                glGenRenderbuffers(1, out buffer);
                glBindRenderbuffer(bufferTarget, buffer);
                glRenderbufferStorage(bufferTarget, attachment[1], Width, Height);
                glFramebufferRenderbuffer(frameTarget, attachment[0], bufferTarget, buffer);
            }
            Check(glCheckFramebufferStatus(frameTarget) == 0x8CD5, "incomplete ocean framebuffer");
            glViewport(0, 0, Width, Height);
            glClearColor(8.0f / 255, 8.0f / 255, 8.0f / 255, 1);
            glEnable(0x0B71);
            glDepthFunc(0x0203); // Three.js default LessEqualDepth.
            glBlendFunc(0x0302, 0x0303);
            int linked = 0;
            foreach (var file in Directory.GetFiles(directory, "*.vert.glsl")) {
                var elapsed = Stopwatch.StartNew();
                glDeleteProgram(Program(file.Substring(0, file.Length - ".vert.glsl".Length)));
                if (Path.GetFileName(file).StartsWith("bench-surface-", StringComparison.Ordinal))
                    Console.WriteLine("{0}: compile and link {1:F3} ms", Path.GetFileName(file), elapsed.Elapsed.TotalMilliseconds);
                linked++;
            }
            Console.WriteLine("Linked {0} shader pairs", linked);
            StraightSurf(directory);
            string streaks = Path.Combine(directory, "wind-streaks");
            if (File.Exists(streaks + ".vert.glsl")) WindFoam(streaks);
            foreach (var file in Directory.GetFiles(directory, "wind-whitecaps-*.vert.glsl"))
                WindFoam(file.Substring(0, file.Length - ".vert.glsl".Length));
            foreach (var file in Directory.GetFiles(directory, "w315-mask-*.vert.glsl"))
                WindFoam(file.Substring(0, file.Length - ".vert.glsl".Length));
            string openSeaFoam = Path.Combine(directory, "open-sea-foam");
            if (File.Exists(openSeaFoam + ".vert.glsl")) WindFoam(openSeaFoam);
            foreach (var file in Directory.GetFiles(directory, "small-water-optics-*.vert.glsl"))
                WindFoam(file.Substring(0, file.Length - ".vert.glsl".Length));
            if (File.Exists(Path.Combine(directory, "horizon-sky-reference.vert.glsl"))) HorizonContinuity(directory);
            HorizonCoverage(directory);
            if (!benchmark) return;
            string floorPath = Path.Combine(directory, "marine-floor-0");
            uint floor = File.Exists(floorPath + ".vert.glsl") ? Program(floorPath) : 0;
            string[] atmosphereNames = { "probe-transmittance", "probe-multiple", "probe-sky-view", "probe-aerial" };
            uint[] atmosphere = File.Exists(Path.Combine(directory, atmosphereNames[0] + ".vert.glsl"))
                ? atmosphereNames.Select(name => Program(Path.Combine(directory, name))).ToArray() : null;
            string[] versions = { "before", "after" };
            Func<string, uint[]> programs = name => versions.Select(version => {
                string path = Path.Combine(directory, "bench-" + name + "-" + version);
                if (!File.Exists(path + ".vert.glsl")) return 0u;
                var elapsed = Stopwatch.StartNew();
                uint program = Program(path);
                if (name == "surface")
                    Console.WriteLine("{0}: repeat compile and link {1:F3} ms", Path.GetFileName(path), elapsed.Elapsed.TotalMilliseconds);
                return program;
            }).ToArray();
            uint[] surfaces = programs("surface"), sprays = programs("spray"),
                stormSprays = programs("storm-spray"), grounds = programs("ground"), shoreLightMasks = programs("shore-light");
            string horizonPath = Path.Combine(directory, "bench-horizon-sky");
            uint horizonSky = File.Exists(horizonPath + ".vert.glsl") ? Program(horizonPath) : 0;
            var sites = Directory.GetFiles(directory, "*-before.bin").Select(file => {
                string label = Path.GetFileNameWithoutExtension(file);
                return label.Substring(0, label.Length - "-before".Length);
            }).OrderBy(site => site);
            int order = 0;
            bool sprayComparison = File.Exists(Path.Combine(directory, "wind-streaks.vert.glsl"));
            bool foamComparison = File.Exists(Path.Combine(directory, "w315-mask-breaker-after.vert.glsl"));
            bool rockWash = File.Exists(Path.Combine(directory, "k-piedade-arches-before.bin"));
            bool waterWeather = File.Exists(Path.Combine(directory, "s-douro-mist-clear-before.bin"));
            bool pairedComparison = sprayComparison || shoreLightMasks[0] != 0;
            foreach (string site in sites) {
                // Reverse the order each round to balance changes in GPU load.
                int rounds = waterWeather ? 6 : pairedComparison ? 2 : 1;
                var pooled = new[] { new List<double>(), new List<double>() };
                var deltas = new double[rounds];
                var tailDeltas = new double[rounds];
                for (int round = 0; round < rounds; round++) {
                    var medians = new double[2];
                    for (int pass = 0; pass < 2; pass++) {
                        int i = (pass + round + order) % 2;
                        string version = versions[i];
                        var timings = Benchmark(Path.Combine(directory, site + "-" + version + ".bin"),
                            surfaces[i], sprays[i], stormSprays[i], floor, grounds[i], shoreLightMasks[i], horizonSky, atmosphere, frame);
                        if (waterWeather) pooled[i].AddRange(timings);
                        medians[i] = timings[Samples / 2];
                        tailDeltas[round] += (i == 0 ? -1 : 1) * timings[(int)(0.95 * Samples)];
                        Console.WriteLine("{0} {1}: {2} GPU samples, median {3:F3} ms, p95 {4:F3} ms",
                            site, version, timings.Length, medians[i], timings[(int)(0.95 * Samples)]);
                    }
                    deltas[round] = medians[1] - medians[0];
                }
                if (pairedComparison)
                    Console.WriteLine("{0}: mean paired median delta {1:F3} ms", site, deltas.Average());
                if (sprayComparison)
                    Check(deltas.Average() <= 0.05, site + ": added GPU cost exceeds the 0.05 ms spray-and-streak budget");
                if (waterWeather) {
                    Console.WriteLine("{0}: mean paired p95 delta {1:F3} ms", site, tailDeltas.Average());
                    // Compute the percentile of every sample, retaining outliers.
                    foreach (var values in pooled) values.Sort();
                    int p95 = (int)(0.95 * pooled[0].Count);
                    Console.WriteLine("{0}: pooled {1} samples each, p95 {2:F3} -> {3:F3} ms, delta {4:F3} ms",
                        site, pooled[0].Count, pooled[0][p95], pooled[1][p95], pooled[1][p95] - pooled[0][p95]);
                }
                if (rockWash) {
                    Console.WriteLine("{0}: mean paired p95 delta {1:F3} ms", site, tailDeltas.Average());
                    Check(tailDeltas.Average() <= 0.20, site + ": added GPU cost exceeds the 0.20 ms rock wash budget");
                } else if (foamComparison)
                    Check(deltas.Average() <= 0.10, site + ": added GPU cost exceeds the 0.10 ms foam budget");
                order++;
            }
            foreach (uint program in surfaces.Concat(sprays).Concat(stormSprays).Concat(grounds).Concat(shoreLightMasks))
                if (program != 0) glDeleteProgram(program);
            if (floor != 0) glDeleteProgram(floor);
            if (horizonSky != 0) glDeleteProgram(horizonSky);
            if (atmosphere != null) foreach (uint program in atmosphere) glDeleteProgram(program);
        }
        finally { eglTerminate(display); }
    }
}
