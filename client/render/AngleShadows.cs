using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glGenRenderbuffers(int count, out uint buffer);
    [DllImport("libGLESv2")] static extern void glBindRenderbuffer(uint target, uint buffer);
    [DllImport("libGLESv2")] static extern void glRenderbufferStorage(uint target, uint format, int width, int height);
    [DllImport("libGLESv2")] static extern void glFramebufferRenderbuffer(uint target, uint attachment, uint type, uint buffer);
    [DllImport("libGLESv2")] static extern void glDeleteBuffers(int count, ref uint buffer);

    public static void RunShadows(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, ProfileShadows);
    }

    static int ShadowVertices(string path, out uint buffer)
    {
        byte[] bytes = File.ReadAllBytes(path);
        float[] vertices = new float[bytes.Length / sizeof(float)];
        Buffer.BlockCopy(bytes, 0, vertices, 0, bytes.Length);
        glGenBuffers(1, out buffer);
        glBindBuffer(0x8892, buffer);
        glBufferData(0x8892, new IntPtr(bytes.Length), vertices, 0x88E4);
        return vertices.Length / 6;
    }

    static void ShadowMesh(uint program, uint buffer, int vertices)
    {
        glBindBuffer(0x8892, buffer);
        int position = glGetAttribLocation(program, "position"), color = glGetAttribLocation(program, "color");
        glEnableVertexAttribArray((uint)position);
        glVertexAttribPointer((uint)position, 3, 0x1406, 0, 24, IntPtr.Zero);
        if (color >= 0)
        {
            glEnableVertexAttribArray((uint)color);
            glVertexAttribPointer((uint)color, 3, 0x1406, 0, 24, new IntPtr(12));
        }
        glDrawArrays(4, 0, vertices);
    }

    static void ShadowDepthBuffer(uint depth, int width, int height)
    {
        glBindRenderbuffer(0x8D41, depth);
        glRenderbufferStorage(0x8D41, 0x81A6, width, height);
        glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depth);
    }

    static void ShadowInputs(uint program, Dictionary<string, float[]> setup, uint[] maps, bool enabled)
    {
        glUseProgram(program);
        bool legacy = Uniform(program, "w13DistantShadowFade") == -1;
        foreach (var item in setup)
        {
            if (legacy && item.Key.StartsWith("w13ShadowParams["))
                glUniform2f(Uniform(program, item.Key), item.Value[0], item.Value[1]);
            else SetFloats(program, item.Key, item.Value);
        }
        for (int i = 0; i < maps.Length; i++)
            LookTexture(program, "w13ShadowMaps[" + i + "]", i, maps[i]);
        glUniform1i(Uniform(program, "w13CascadeCount"), enabled ? 3 : 0);
        glUniform1i(Uniform(program, "receiveShadow"), enabled ? 1 : 0);
    }

    static void ShadowMaps(uint program, Dictionary<string, float[]> setup, uint[] maps,
                           uint depth, uint caster, int vertices, uint[] depthMaps = null)
    {
        glUseProgram(program);
        glUniform1i(Uniform(program, "depthPass"), 1);
        glEnable(0x0B71); // Depth test
        glEnable(0x0B44); // Cull back faces, matching open buildings' front-only shadow sides.
        glClearColor(1, 1, 1, 1);
        for (int i = 0; i < 3; i++)
        {
            int size = i == 0 ? 2048 : 1024;
            if (depthMaps == null) ShadowDepthBuffer(depth, size, size);
            else glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depthMaps[i]);
            Attach(maps[i]);
            glViewport(0, 0, size, size);
            glClear(0x4000 | 0x0100);
            SetFloats(program, "lightMatrix", setup["mapFromWorld[" + i + "]"]);
            ShadowMesh(program, caster, vertices);
        }
        glDisable(0x0B44);
        glDisable(0x0B71);
        glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, 0);
    }

    static void WriteShadowPixels(string path, int width, int height)
    {
        byte[] pixels = new byte[width * height * 4];
        var buffer = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        try { glReadPixels(0, 0, width, height, 0x1908, 0x1401, buffer.AddrOfPinnedObject()); }
        finally { buffer.Free(); }
        CheckGl("Shadow readback");
        File.WriteAllBytes(path, pixels);
    }

    static void ProfileShadows(Dictionary<string, uint> programs, string sources)
    {
        uint framebuffer, depth, triangle, caster;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenRenderbuffers(1, out depth);
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60), new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        uint[] maps = { Texture2D(0, 2048, 2048, null), Texture2D(1, 1024, 1024, null),
                        Texture2D(2, 1024, 1024, null), Texture2D(3, 1, 1, null) };
        for (int i = 0; i < maps.Length; i++)
        {
            glActiveTexture((uint)(0x84C0 + i));
            glBindTexture(0x0DE1, maps[i]);
            glTexParameteri(0x0DE1, 0x2800, 0x2600);
            glTexParameteri(0x0DE1, 0x2801, 0x2600);
        }
        if (programs.ContainsKey("streetBefore"))
        {
            ProfileStreetShadows(programs, sources, depth, maps);
            return;
        }
        uint block = Texture2D(4, 480, 12, null);
        uint timing = programs.ContainsKey("blockBefore") ? Texture2D(5, 1280, 720, null) : 0;
        string[] labels = programs.ContainsKey("blockBefore") ? new[] { "Before", "Current" } : new[] { "Current" };
        int vertices;
        for (int i = 0; File.Exists(Path.Combine(sources, "block-" + i + ".txt")); i++)
        {
            string name = "block-" + i;
            vertices = ShadowVertices(Path.Combine(sources, name + ".geometry.bin"), out caster);
            var setup = LookUniforms(Path.Combine(sources, name + ".txt"));
            ShadowMaps(programs["depth"], setup, maps, depth, caster, vertices);
            foreach (string label in labels)
            {
                uint program = programs["block" + label];
                glBindBuffer(0x8892, triangle);
                FullscreenProgram(program);
                ShadowInputs(program, setup, maps, true);
                Attach(block);
                LookDraw(480, 12);
                WriteShadowPixels(Path.Combine(sources, name + "-" + label + ".bin"), 480, 12);
                if (i == 0 && timing != 0)
                {
                    Attach(timing);
                    TimeHorizonDraws("8 degree shadow filter " + label, 1280, 720);
                }
            }
        }

        if (programs.ContainsKey("goldenScene")) ProfileGolden(programs, sources, depth, triangle, maps);
        if (!File.Exists(Path.Combine(sources, "city-casters.bin"))) return;
        const int width = 640, height = 360;
        uint ground;
        vertices = ShadowVertices(Path.Combine(sources, "city-casters.bin"), out caster);
        int groundVertices = ShadowVertices(Path.Combine(sources, "city-ground.bin"), out ground);
        uint scene = FloatTexture(4, width, height);
        uint display = Texture2D(5, width, height, null);
        string[] variants = programs.ContainsKey("cityBefore") ?
            new[] { "Before", "Plane", "Current", "Off", "Relaxed", "ProbePlane", "Probe" } :
            new[] { "Plane", "Current", "Off", "Relaxed", "ProbePlane", "Probe" };
        Texture3D(12, 32, File.ReadAllBytes(Path.Combine(sources, "look-lut.rgba")));
        for (int i = 0; File.Exists(Path.Combine(sources, "city-" + i + ".txt")); i++)
        {
            string name = "city-" + i;
            var setup = LookUniforms(Path.Combine(sources, name + ".txt"));
            ShadowMaps(programs["depth"], setup, maps, depth, caster, vertices);
            foreach (string label in variants)
            {
                bool probe = label.StartsWith("Probe");
                uint program = programs[probe ? "cityProbe" : label == "Before" ? "cityBefore" : "cityCurrent"];
                ShadowInputs(program, setup, maps, label != "Off");
                if (label == "Plane" || label == "ProbePlane") glUniform1f(Uniform(program, "w13DistantShadowFade"), 0);
                ShadowDepthBuffer(depth, width, height);
                Attach(probe ? display : scene);
                glViewport(0, 0, width, height);
                float[] sky = setup["skyColor"];
                glClearColor(sky[0], sky[1], sky[2], probe ? 0 : 1);
                glClear(0x4000 | 0x0100);
                glEnable(0x0B71);
                glEnable(0x0B44);
                ShadowMesh(program, ground, groundVertices);
                ShadowMesh(program, caster, vertices);
                glDisable(0x0B44);
                glDisable(0x0B71);
                glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, 0);
                if (probe)
                {
                    WriteShadowPixels(Path.Combine(sources, name + "-" + label + ".bin"), width, height / 2);
                    continue;
                }

                glBindBuffer(0x8892, triangle);
                uint exposure = LookExposure(programs, scene, 64, setup["twilight"][0],
                    label == "Relaxed" ? 0 : setup["golden"][0]);
                program = programs["lookPost"];
                FullscreenProgram(program);
                LookTexture(program, "tColor", 0, scene);
                LookTexture(program, "tExposure", 13, exposure);
                glUniform1i(Uniform(program, "tLisbon"), 12);
                glUniform1f(Uniform(program, "uLutSize"), 32);
                glUniform1i(Uniform(program, "uAutoExposure"), 1);
                glUniform1i(Uniform(program, "uTonemap"), 3);
                glUniform1i(Uniform(program, "uFilter"), 1);
                glUniform1i(Uniform(program, "uEncode"), 1);
                Attach(display);
                LookDraw(width, height);
                WriteShadowPixels(Path.Combine(sources, name + "-" + label + ".bin"), width, height / 2);
            }
        }
    }

    static void ProfileStreetShadows(Dictionary<string, uint> programs, string sources, uint depth, uint[] maps)
    {
        const int width = 1280, height = 720;
        uint mask = Texture2D(4, width, height, null);
        var depthMaps = new uint[3];
        for (int i = 0; i < depthMaps.Length; i++)
        {
            glGenRenderbuffers(1, out depthMaps[i]);
            int size = i == 0 ? 2048 : 1024;
            glBindRenderbuffer(0x8D41, depthMaps[i]);
            glRenderbufferStorage(0x8D41, 0x81A6, size, size);
        }

        for (int i = 0; File.Exists(Path.Combine(sources, "street-" + i + "-Before.txt")); i++)
        {
            string name = "street-" + i;
            uint caster, ground;
            int casterVertices = ShadowVertices(Path.Combine(sources, name + "-casters.bin"), out caster);
            int groundVertices = ShadowVertices(Path.Combine(sources, name + "-ground.bin"), out ground);
            foreach (string label in new[] { "Before", "Current" })
            {
                var setup = LookUniforms(Path.Combine(sources, name + "-" + label + ".txt"));
                Action draw = () => ShadowMaps(programs["depth"], setup, maps, depth, caster, casterVertices, depthMaps);
                TimeHorizonDraws(name + " shadow maps " + label, width, height, null, draw);
                uint program = programs["street" + label];
                ShadowInputs(program, setup, maps, true);
                Attach(mask);
                ShadowDepthBuffer(depth, width, height);
                glViewport(0, 0, width, height);
                glClearColor(0, 0, 0, 0);
                glClear(0x4000 | 0x0100);
                glEnable(0x0B71);
                glEnable(0x0B44);
                glUniform1i(Uniform(program, "streetReceiver"), 1);
                ShadowMesh(program, ground, groundVertices);
                glUniform1i(Uniform(program, "streetReceiver"), 0);
                ShadowMesh(program, caster, casterVertices);
                glDisable(0x0B44);
                glDisable(0x0B71);
                glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, 0);
                WriteShadowPixels(Path.Combine(sources, name + "-" + label + ".bin"), width, height);
            }
            glDeleteBuffers(1, ref ground);
            glDeleteBuffers(1, ref caster);
        }
    }

    static void ProfileGolden(Dictionary<string, uint> programs, string sources, uint depth, uint triangle, uint[] maps)
    {
        const int width = 640, height = 360;
        uint scene = FloatTexture(4, width, height);
        uint display = Texture2D(5, width, height, null);
        uint transmittance = FloatTexture(6, 256, 64), scatter = FloatTexture(7, 32, 32);
        uint skyView = FloatTexture(8, 192, 108);
        uint cloud = FloatTexture(9, 192, 192), aerial = FloatTexture(10, 256, 32);
        Texture3D(1, 40, File.ReadAllBytes(Path.Combine(sources, "shape.rgba")));
        Texture3D(2, 28, File.ReadAllBytes(Path.Combine(sources, "detail.rgba")));
        uint weather = Texture2D(3, 128, 128, File.ReadAllBytes(Path.Combine(sources, "weather.rgba")));
        NoiseMipmaps(true, true);
        Texture3D(12, 32, File.ReadAllBytes(Path.Combine(sources, "look-lut.rgba")));
        for (int i = 0; File.Exists(Path.Combine(sources, "golden-" + i + ".txt")); i++)
        {
            string name = "golden-" + i;
            var setup = LookUniforms(Path.Combine(sources, name + ".txt"));
            string geometry = "golden-" + (int)setup["geometryId"][0];
            uint caster, ground;
            int vertices = ShadowVertices(Path.Combine(sources, geometry + "-casters.bin"), out caster);
            int groundVertices = ShadowVertices(Path.Combine(sources, geometry + "-ground.bin"), out ground);
            ShadowMaps(programs["depth"], setup, maps, depth, caster, vertices);
            glBindBuffer(0x8892, triangle);
            foreach (string pass in new[] { "Transmittance", "Multiscatter", "SkyView", "Aerial" })
            {
                uint program = programs["golden" + pass];
                FullscreenProgram(program);
                foreach (var item in setup) SetFloats(program, item.Key, item.Value);
                if (pass != "Transmittance") LookTexture(program, "tTransmittance", 6, transmittance);
                if (pass == "SkyView" || pass == "Aerial") LookTexture(program, "tSkyMulti", 7, scatter);
                switch (pass)
                {
                    case "Transmittance": Attach(transmittance); LookDraw(256, 64); break;
                    case "Multiscatter": Attach(scatter); LookDraw(32, 32); break;
                    case "SkyView": Attach(skyView); LookDraw(192, 108); break;
                    case "Aerial": Attach(aerial); LookDraw(256, 32); break;
                }
            }

            foreach (string version in new[] { "W136", "current", "walls" })
            {
                bool old = version == "W136", walls = version == "walls";
                if (walls && setup["probeWall"][0] == 0) continue;
                Attach(walls ? display : scene);
                glClearColor(0, 0, 0, 0);
                glClear(0x4000);
                if (!walls)
                {
                    uint cloudProgram = programs["goldenCloud"];
                    glBindBuffer(0x8892, triangle);
                    FullscreenProgram(cloudProgram);
                    foreach (var item in setup) SetFloats(cloudProgram, item.Key, item.Value);
                    if (old) glUniform1f(Uniform(cloudProgram, "skyGoldenCloud"), 0);
                    glUniform1i(Uniform(cloudProgram, "skyShapeNoise"), 1);
                    glUniform1i(Uniform(cloudProgram, "skyDetailNoise"), 2);
                    LookTexture(cloudProgram, "skyWeatherMap", 11, weather);
                    Attach(cloud);
                    LookDraw(192, 192);
                    Attach(scene);
                    uint sky = programs["goldenBackdrop"];
                    FullscreenProgram(sky);
                    foreach (var item in setup) SetFloats(sky, item.Key, item.Value);
                    LookTexture(sky, "tSkyView", 8, skyView);
                    glUniform1i(Uniform(sky, "skyShapeNoise"), 1);
                    LookDraw(width, height);
                }
                uint program = programs[walls ? "goldenWalls" : "goldenScene"];
                ShadowInputs(program, setup, maps, true);
                LookTexture(program, "cloudShadow", 9, cloud);
                LookTexture(program, "aerial", 10, aerial);
                if (old)
                {
                    SetFloats(program, "beam", setup["beforeBeam"]);
                    SetFloats(program, "fill", setup["beforeFill"]);
                }
                ShadowDepthBuffer(depth, width, height);
                glViewport(0, 0, width, height);
                glClear(0x0100);
                glEnable(0x0B71);
                glEnable(0x0B44);
                glUniform1i(Uniform(program, "classifyWall"), 0);
                ShadowMesh(program, ground, groundVertices);
                glUniform1i(Uniform(program, "classifyWall"), 1);
                ShadowMesh(program, caster, vertices);
                glDisable(0x0B44);
                glDisable(0x0B71);
                glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, 0);
                if (!walls)
                {
                    glBindBuffer(0x8892, triangle);
                    uint exposure = LookExposure(programs, scene, 64, setup["twilight"][0],
                        setup["golden"][0], night: setup["night"][0],
                        exposurePass: old ? "lookExposureW136" : "lookExposure",
                        measureCoverage: !old && setup["golden"][0] > 0);
                    Attach(exposure);
                    SaveFloatPixels(Path.Combine(sources, name + "-" + version + "-ev.bin"), 1, 1);
                    program = programs[old ? "lookPostW136" : "lookPost"];
                    FullscreenProgram(program);
                    LookTexture(program, "tColor", 0, scene);
                    LookTexture(program, "tExposure", 13, exposure);
                    glUniform1i(Uniform(program, "tLisbon"), 12);
                    glUniform1f(Uniform(program, "uLutSize"), 32);
                    glUniform1f(Uniform(program, "uNight"), setup["night"][0]);
                    if (old) glUniform1f(Uniform(program, "uGoldenLift"), setup["golden"][0]);
                    glUniform1i(Uniform(program, "uAutoExposure"), 1);
                    glUniform1i(Uniform(program, "uTonemap"), 3);
                    glUniform1i(Uniform(program, "uFilter"), 1);
                    glUniform1i(Uniform(program, "uEncode"), 1);
                    Attach(display);
                    LookDraw(width, height);
                }
                WriteShadowPixels(Path.Combine(sources, name + "-" + version + ".bin"), width, height);
            }
            glDeleteBuffers(1, ref caster);
            glDeleteBuffers(1, ref ground);
        }
    }
}
