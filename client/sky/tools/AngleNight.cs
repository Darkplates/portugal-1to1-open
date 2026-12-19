using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    public static void RunWithDarkSky(string angleDirectory, string sources, bool benchmark, int galaxySites,
        int horizonSites, bool stipple, int daylightSites, bool daylightBaseline, bool occlusion, bool occlusionBaseline)
    {
        RunWithProfile(angleDirectory, sources, benchmark, galaxySites, horizonSites, stipple, daylightSites,
            daylightBaseline, occlusion, occlusionBaseline, ProfileDarkSky);
    }

    [DllImport("libGLESv2")] static extern void glUniformMatrix3fv(int location, int count, int transpose, float[] values);
    [DllImport("libGLESv2")] static extern void glBlendFunc(uint src, uint dst);
    [DllImport("libGLESv2")] static extern void glDeleteTextures(int count, ref uint texture);

    static Dictionary<string, float[]> NightUniforms(string file)
    {
        var result = new Dictionary<string, float[]>();
        foreach (var line in File.ReadAllLines(file))
        {
            string[] parts = line.Split(' ');
            var value = new float[parts.Length - 1];
            for (int i = 0; i < value.Length; i++) value[i] = float.Parse(parts[i + 1], CultureInfo.InvariantCulture);
            result.Add(parts[0], value);
        }
        return result;
    }

    static void SetNightUniforms(uint program, Dictionary<string, float[]> uniforms)
    {
        glUseProgram(program);
        foreach (var pair in uniforms)
        {
            if (pair.Value.Length == 9)
                glUniformMatrix3fv(glGetUniformLocation(program, pair.Key), 1, 0, pair.Value);
            else SetFloats(program, pair.Key, pair.Value);
        }
        string[] samplers = {
            "tTransmittance", "skyShapeNoise", "skyDetailNoise", "skyWeatherMap", "tSkyMulti",
            "skyHistory", "tAerialPerspective", "", "tSkyView", "skyCloudBuffer"
        };
        for (int i = 0; i < samplers.Length; i++)
            if (samplers[i] != "") glUniform1i(glGetUniformLocation(program, samplers[i]), i);
        // The High and Ultra cumulus volumes take the units of the noise they stand in for.
        glUniform1i(glGetUniformLocation(program, "skyCumulusShape"), 1);
        glUniform1i(glGetUniformLocation(program, "skyCumulusDetail"), 2);
    }

    static void NightPoints(uint program, uint stars)
    {
        glBindBuffer(0x8892, stars);
        int position = glGetAttribLocation(program, "position"), star = glGetAttribLocation(program, "aStar");
        glEnableVertexAttribArray((uint)position);
        glEnableVertexAttribArray((uint)star);
        glVertexAttribPointer((uint)position, 3, 0x1406, 0, 20, IntPtr.Zero);
        glVertexAttribPointer((uint)star, 2, 0x1406, 0, 20, new IntPtr(12));
    }

    static uint NightBuffer(float[] data)
    {
        uint buffer;
        glGenBuffers(1, out buffer);
        glBindBuffer(0x8892, buffer);
        glBufferData(0x8892, new IntPtr(data.Length * 4), data, 0x88E4);
        return buffer;
    }

    static void SaveNightBytes(string file, int width, int height)
    {
        var bytes = new byte[width * height * 4];
        var pinned = GCHandle.Alloc(bytes, GCHandleType.Pinned);
        try { glReadPixels(0, 0, width, height, 0x1908, 0x1401, pinned.AddrOfPinnedObject()); }
        finally { pinned.Free(); }
        File.WriteAllBytes(file, bytes);
    }

    static void ProfileDarkSky(Dictionary<string, uint> programs, string sources)
    {
        const int width = 1280, height = 720;
        uint framebuffer;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        uint triangle = NightBuffer(new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 });
        Texture3D(1, 40, File.ReadAllBytes(Path.Combine(sources, "shape.rgba")));
        Texture3D(2, 28, File.ReadAllBytes(Path.Combine(sources, "detail.rgba")));
        Texture2D(3, 128, 128, File.ReadAllBytes(Path.Combine(sources, "weather.rgba")));
        uint lisbon = Texture3D(12, 32, File.ReadAllBytes(Path.Combine(sources, "night-lut.rgba")));
        NoiseMipmaps(true, true);
        var smaaLookup = new uint[2];
        for (int i = 0; i < smaaLookup.Length; i++)
        {
            using (var image = new System.Drawing.Bitmap(Path.Combine(sources, "night-lut-" + i + ".png")))
            {
                var rgba = new byte[image.Width * image.Height * 4];
                for (int y = 0, j = 0; y < image.Height; y++)
                    for (int x = 0; x < image.Width; x++)
                    {
                        var pixel = image.GetPixel(x, y);
                        rgba[j++] = pixel.R;
                        rgba[j++] = pixel.G;
                        rgba[j++] = pixel.B;
                        rgba[j++] = pixel.A;
                    }
                smaaLookup[i] = Texture2D(10 + i, image.Width, image.Height, rgba);
            }
            ConfigureTexture(0x0DE1, 0x812F);
            if (i == 1)
            {
                glTexParameteri(0x0DE1, 0x2800, 0x2600);
                glTexParameteri(0x0DE1, 0x2801, 0x2600);
            }
        }
        uint scene = FloatTexture(7, width, height), background = FloatTexture(7, width, height);
        uint displayTarget = Texture2D(7, width, height, null);
        uint final = Texture2D(7, width, height, null), edges = FloatTexture(7, width, height), weights = FloatTexture(7, width, height);
        uint exposure = FloatTexture(7, 1, 1);
        var versions = new[] { "Before", "After" };
        var catalogues = new[] { "Before", "After", "AfterLegacy" };
        var fields = new uint[catalogues.Length];
        var counts = new int[catalogues.Length];
        for (int i = 0; i < catalogues.Length; i++)
        {
            byte[] bytes = File.ReadAllBytes(Path.Combine(sources, "stars" + catalogues[i] + ".vertices"));
            var values = new float[bytes.Length / 4];
            Buffer.BlockCopy(bytes, 0, values, 0, bytes.Length);
            counts[i] = values.Length / 5;
            fields[i] = NightBuffer(values);
        }

        Action<uint> screen = program => {
            glBindBuffer(0x8892, triangle);
            FullscreenProgram(program);
        };
        Action<uint, Dictionary<string, float[]>, int, int> skyPass = (program, uniforms, w, h) => {
            screen(program);
            SetNightUniforms(program, uniforms);
            glUniform1i(Uniform(program, "skySteps"), 18);
            glUniform1i(Uniform(program, "skyLightSteps"), 3);
            LookDraw(w, h);
        };
        Action<int, Dictionary<string, float[]>, int, int, bool> drawScene = (version, uniforms, w, h, withStars) => {
            skyPass(programs["nightDisplay" + versions[version]], uniforms, w, h);
            if (!withStars || uniforms["skyNight"][0] <= 0.002f) return;
            glEnable(0x0BE2); // GL_BLEND
            glBlendFunc(0x0302, 1); // Three.js non-premultiplied AdditiveBlending.
            float rural = uniforms["skyDarkSite"][0];
            for (int i = 0; i < catalogues.Length; i++)
            {
                if (version == 0 ? i != 0 : !(i == 1 && rural > 0) && !(i == 2 && rural < 1)) continue;
                uint points = programs["nightStars" + catalogues[i]];
                SetNightUniforms(points, uniforms);
                NightPoints(points, fields[i]);
                glDrawArrays(0, 0, counts[i]);
            }
            glDisable(0x0BE2);
        };

        var meter = new uint[3];
        for (int i = 0, size = 64; i < meter.Length; i++, size /= 4)
            meter[i] = FloatTexture(7, size, size);
        var bloomDown = new uint[4];
        var bloomUp = new uint[3];
        for (int i = 0; i < bloomDown.Length; i++)
        {
            int w = width >> (i+1), h = height >> (i+1);
            bloomDown[i] = FloatTexture(7, w, h);
            if (i < bloomUp.Length) bloomUp[i] = FloatTexture(7, w, h);
        }

        int sites = int.Parse(File.ReadAllText(Path.Combine(sources, "night-count.txt")));
        for (int site = 0; site < sites; site++)
        {
            string path = Path.Combine(sources, "night-" + site);
            var baseUniforms = NightUniforms(path + ".txt");
            var passes = new[] {
                new[] { "transmittance", "0", "256", "64" }, new[] { "multiscatter", "4", "32", "32" },
                new[] { "skyView", "8", "192", "108" }, new[] { "aerial", "6", "256", "32" },
            };
            var passTextures = new uint[passes.Length];
            for (int i = 0; i < passes.Length; i++)
            {
                string[] pass = passes[i];
                int w = int.Parse(pass[2]), h = int.Parse(pass[3]);
                passTextures[i] = FloatTexture(int.Parse(pass[1]), w, h);
                Attach(passTextures[i]);
                skyPass(programs[pass[0]], baseUniforms, w, h);
            }

            var cloud = new[] { FloatTexture(5, width/4, height/4), FloatTexture(9, width/4, height/4) };
            foreach (string pose in File.Exists(path + "-pan.txt") ? new[] { "pose", "pan" } : new[] { "pose" })
            {
                var uniforms = new Dictionary<string, float[]>(baseUniforms);
                if (pose == "pan")
                    foreach (var pair in NightUniforms(path + "-pan.txt")) uniforms[pair.Key] = pair.Value;
                float[] projectedView = new float[16];
                for (int row = 0; row < 4; row++)
                    for (int col = 0; col < 4; col++)
                        for (int k = 0; k < 4; k++)
                            projectedView[col*4+row] += uniforms["projectionMatrix"][k*4+row]*uniforms["viewMatrix"][col*4+k];
                uniforms["skyPreviousViewProjection"] = projectedView;
                uint clouds = programs["clouds"];
                for (int frame = 0; frame < 16; frame++)
                {
                    uniforms["skyFrame"] = new[] { (float)frame };
                    uniforms["skyHistoryWeight"] = new[] { frame == 0 ? 0f : 0.83f };
                    Attach(cloud[frame%2]);
                    glUseProgram(clouds);
                    LookTexture(clouds, "skyHistory", 5, cloud[1-frame%2]);
                    skyPass(clouds, uniforms, width/4, height/4);
                }
                glActiveTexture(0x84C9);
                glBindTexture(0x0DE1, cloud[1]);
                for (int version = 0; version < versions.Length; version++)
                {
                    string output = path + "-" + pose + versions[version];
                    Attach(scene);
                    drawScene(version, uniforms, width, height, true);
                    NightExposure(programs, screen, scene, meter, exposure, uniforms);
                    SaveFloatPixels(output + "-ev.bin", 1, 1);
                    NightPost(programs, screen, scene, exposure, displayTarget, final, edges, weights, lisbon,
                        smaaLookup, bloomDown, bloomUp, uniforms, width, height);
                    SaveNightBytes(output + "-stars.rgba", width, height);

                    Attach(background);
                    drawScene(version, uniforms, width, height, false);
                    NightPost(programs, screen, background, exposure, displayTarget, final, edges, weights, lisbon,
                        smaaLookup, bloomDown, bloomUp, uniforms, width, height);
                    SaveNightBytes(output + "-background.rgba", width, height);

                    if (site == 1 && pose == "pose" && File.Exists(Path.Combine(sources, "night-time.txt")))
                    {
                        const int w = 2560, h = 1440;
                        uint timed = FloatTexture(7, w, h);
                        uint timedCloud = FloatTexture(9, w/4, h/4);
                        Attach(timedCloud);
                        uniforms["skyHistoryWeight"] = new[] { 0f };
                        skyPass(clouds, uniforms, w/4, h/4);
                        uniforms["skyStarViewport"] = new[] { 0f,0f,(float)w,(float)h };
                        Attach(timed);
                        TimeHorizonDraws("Sky and stars " + versions[version], w, h, null, () =>
                            drawScene(version, uniforms, w, h, true));
                        uniforms["skyStarViewport"] = new[] { 0f,0f,(float)width,(float)height };
                        glActiveTexture(0x84C9);
                        glBindTexture(0x0DE1, cloud[1]);
                        glDeleteTextures(1, ref timed);
                        glDeleteTextures(1, ref timedCloud);
                    }
                }
            }
            foreach (uint texture in passTextures)
            {
                uint id = texture;
                glDeleteTextures(1, ref id);
            }
            foreach (uint texture in cloud)
            {
                uint id = texture;
                glDeleteTextures(1, ref id);
            }
            CheckGl("Night sky " + site);
        }
    }

    static void NightExposure(Dictionary<string, uint> programs, Action<uint> screen, uint scene,
        uint[] meter, uint exposure, Dictionary<string, float[]> uniforms)
    {
        uint program = programs["nightMeter"];
        screen(program);
        LookTexture(program, "tColor", 7, scene);
        int size = (int)uniforms["nightMeterSize"][0];
        glUniform2f(Uniform(program, "uCell"), 1f/size, 1f/size);
        Attach(meter[0]);
        LookDraw(size, size);
        for (int i = 1; i < meter.Length; i++)
        {
            size /= 4;
            program = programs["nightReduce"];
            screen(program);
            LookTexture(program, "tColor", 7, meter[i-1]);
            Attach(meter[i]);
            LookDraw(size, size);
        }
        program = programs["nightExposure"];
        screen(program);
        LookTexture(program, "tMeter", 7, meter[meter.Length-1]);
        foreach (string name in new[] { "uNight", "uTwilight", "uGolden" })
            glUniform1f(Uniform(program,name), uniforms[name][0]);
        Attach(exposure);
        LookDraw(1, 1);
    }

    static void NightPost(Dictionary<string, uint> programs, Action<uint> screen, uint scene,
        uint exposure, uint displayTarget, uint final, uint edges, uint weights, uint lisbon,
        uint[] smaaLookup, uint[] down, uint[] up, Dictionary<string, float[]> uniforms, int width, int height)
    {
        int levels = (int)uniforms["nightBloomLevels"][0];
        float night = uniforms["uNight"][0];
        uint input = scene;
        for (int i = 0; i < levels; i++)
        {
            uint program = programs["nightBloomDown"];
            screen(program);
            LookTexture(program, "tColor", 7, input);
            LookTexture(program, "tExposure", 13, exposure);
            glUniform1i(Uniform(program,"uPrefilter"), i == 0 ? 1 : 0);
            glUniform1i(Uniform(program,"uAutoExposure"), i == 0 ? 1 : 0);
            glUniform1f(Uniform(program,"uNight"), night);
            glUniform2f(Uniform(program,"uPixel"), 1f/(width>>i), 1f/(height>>i));
            input = down[i];
            Attach(input);
            LookDraw(width>>(i+1), height>>(i+1));
        }
        for (int i = levels-2; i >= 0; i--)
        {
            uint program = programs["nightBloomUp"];
            screen(program);
            LookTexture(program, "tColor", 7, down[i]);
            LookTexture(program, "tSmall", 13, input);
            glUniform1f(Uniform(program,"uNight"), night);
            glUniform2f(Uniform(program,"uPixel"), 1f/(width>>(i+2)), 1f/(height>>(i+2)));
            input = up[i];
            Attach(input);
            LookDraw(width>>(i+1), height>>(i+1));
        }
        uint post = programs["nightPost"];
        screen(post);
        LookTexture(post, "tColor", 7, scene);
        LookTexture(post, "tBloom", 14, input);
        LookTexture(post, "tExposure", 13, exposure);
        LookTexture(post, "tLisbon", 12, lisbon, 0x806F);
        glUniform1i(Uniform(post,"uAutoExposure"), 1);
        glUniform1i(Uniform(post,"uTonemap"), 3);
        glUniform1i(Uniform(post,"uFilter"), 1);
        glUniform1i(Uniform(post,"uEncode"), 1);
        glUniform1f(Uniform(post,"toneMappingExposure"), 1);
        glUniform1f(Uniform(post,"uLutSize"), 32);
        glUniform1f(Uniform(post,"uBloom"), 0.055f+0.045f*(1-night));
        glUniform1f(Uniform(post,"uNight"), night);
        glUniform1f(Uniform(post,"uVignette"), 0.12f);
        glUniform1f(Uniform(post,"uSharpen"), uniforms["nightSharpen"][0]);
        glUniform2f(Uniform(post,"uPixel"), 1f/width, 1f/height);
        Attach(displayTarget);
        LookDraw(width,height);

        input = displayTarget;
        var targets = new[] { edges, weights, final };
        var stages = new[] { "Edges", "Weights", "Blend" };
        var unit = new float[] { 1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1 };
        for (int i = 0; i < stages.Length; i++)
        {
            uint program = programs["nightSmaa" + stages[i]];
            screen(program);
            SetFloats(program, "projectionMatrix", unit);
            SetFloats(program, "modelViewMatrix", unit);
            glUniform2f(Uniform(program,"resolution"), 1f/width, 1f/height);
            LookTexture(program, "tDiffuse", 7, input);
            LookTexture(program, "tColor", 13, displayTarget);
            LookTexture(program, "tArea", 10, smaaLookup[0]);
            LookTexture(program, "tSearch", 11, smaaLookup[1]);
            input = targets[i];
            Attach(input);
            glClearColor(0,0,0,0);
            glClear(0x00004000); // The edge detector discards pixels.
            LookDraw(width,height);
        }
    }
}
