using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;

public static partial class SkyAngleSmoke
{
    const int LookWidth = 2560, LookHeight = 1440;

    static int Uniform(uint program, string name) { return glGetUniformLocation(program, name); }

    static void LookTexture(uint program, string name, int slot, uint texture, uint target = 0x0DE1)
    {
        glActiveTexture((uint)(0x84C0 + slot));
        glBindTexture(target, texture);
        glUniform1i(Uniform(program, name), slot);
    }

    static void LookDraw(int width, int height)
    {
        glViewport(0, 0, width, height);
        glDrawArrays(4, 0, 3);
    }

    static Dictionary<string, float[]> LookUniforms(string file)
    {
        var result = new Dictionary<string, float[]>();
        foreach (var line in File.ReadLines(file))
        {
            var parts = line.Split(' ');
            var values = new float[parts.Length - 1];
            for (int i = 0; i < values.Length; i++) values[i] = float.Parse(parts[i + 1], CultureInfo.InvariantCulture);
            result.Add(parts[0], values);
        }
        return result;
    }

    static void ProfileDaylight(Dictionary<string, uint> programs, string sources, int siteCount, bool baseline)
    {
        uint framebuffer, triangle;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60), new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        Texture3D(1, 40, File.ReadAllBytes(Path.Combine(sources, "shape.rgba")));
        Texture3D(2, 28, File.ReadAllBytes(Path.Combine(sources, "detail.rgba")));
        Texture2D(3, 128, 128, File.ReadAllBytes(Path.Combine(sources, "weather.rgba")));
        Texture3D(12, 32, File.ReadAllBytes(Path.Combine(sources, "look-lut.rgba")));
        NoiseMipmaps(true, true);
        uint screen = FloatTexture(7, LookWidth, LookHeight);
        uint readback = FloatTexture(10, LookWidth, LookHeight, false, true);
        foreach (var suffix in baseline ? new[] { "LookBefore", "" } : new[] { "" })
        {
            for (int site = 0; site < siteCount; site++)
            {
                var uniforms = LookUniforms(Path.Combine(sources, "daylight-" + site + ".txt"));
                bool before = suffix.Length > 0;
                bool facades = uniforms.ContainsKey("facadeElevation");
                if (before && facades) continue;
                if (before)
                {
                    uniforms["skySolarTransmission"] = uniforms["oldSolarTransmission"];
                    uniforms["skyCloudAmbient"] = uniforms["oldCloudAmbient"];
                    uniforms["uFogColor"] = uniforms["oldFogColor"];
                    uniforms["skyLayerCover"] = uniforms["oldLayerCover"];
                }
                var textures = new uint[9];
                Action<uint> setup = program => {
                    FullscreenProgram(program);
                    LookTexture(program, "tTransmittance", 0, textures[0]);
                    LookTexture(program, "tSkyMulti", 4, textures[4]);
                    LookTexture(program, "tAerialPerspective", 6, textures[6]);
                    LookTexture(program, "tSkyView", 8, textures[8]);
                    glUniform1i(Uniform(program, "skyShapeNoise"), 1);
                    glUniform1i(Uniform(program, "skyDetailNoise"), 2);
                    glUniform1i(Uniform(program, "skyCumulusShape"), 1);
                    glUniform1i(Uniform(program, "skyCumulusDetail"), 2);
                    glUniform1i(Uniform(program, "skyWeatherMap"), 3);
                    foreach (var uniform in uniforms) SetFloats(program, uniform.Key, uniform.Value);
                };
                Attach(screen);
                foreach (var pass in new[] {
                    new[] { "transmittance", "0", "256", "64" }, new[] { "multiscatter", "4", "32", "32" },
                    new[] { "skyView", "8", "192", "108" }, new[] { "aerial", "6", "256", "32" }
                })
                {
                    setup(programs[pass[0] + suffix]);
                    int w = int.Parse(pass[2]), h = int.Parse(pass[3]);
                    LookDraw(w, h);
                    int slot = int.Parse(pass[1]);
                    textures[slot] = FloatTexture(slot, w, h, true);
                    if (site == 1) TimeHorizonDraws(pass[0] + suffix, w, h);
                }
                Attach(readback);
                if (facades)
                {
                    ProfileFacades(programs, sources, uniforms, setup, readback);
                    continue;
                }
                setup(programs["daylightSky" + suffix]);
                LookDraw(512, 14);
                SaveFloatPixels(Path.Combine(sources, "daylight" + (before ? "Before" : "") + "-" + site + ".bin"), 512, 14);
                if (!before)
                {
                    setup(programs["daylightCloud"]);
                    LookDraw(4, 1);
                    SaveFloatPixels(Path.Combine(sources, "daylightCloud-" + site + ".bin"), 4, 1);
                }
                if (site != 1) continue;

                foreach (var row in File.ReadLines(Path.Combine(sources, "look-quality.txt")))
                {
                    var fields = row.Split(' ');
                    float scale = float.Parse(fields[1], CultureInfo.InvariantCulture);
                    float cloudScale = float.Parse(fields[2], CultureInfo.InvariantCulture);
                    int w = (int)Math.Round(LookWidth*scale), h = (int)Math.Round(LookHeight*scale);
                    int cw = (int)Math.Round(Math.Ceiling(w*cloudScale)), ch = (int)Math.Round(Math.Ceiling(h*cloudScale));
                    uint clouds = programs["clouds" + suffix];
                    setup(clouds);
                    glUniform1i(Uniform(clouds, "skySteps"), int.Parse(fields[3]));
                    glUniform1i(Uniform(clouds, "skyLightSteps"), int.Parse(fields[4]));
                    glUniform1f(Uniform(clouds, "skyInterleave"), int.Parse(fields[6]));
                    Attach(screen);
                    LookDraw(cw, ch);
                    uint history = FloatTexture(5, cw, ch, true);
                    LookTexture(clouds, "skyHistory", 5, history);
                    glUniform1f(Uniform(clouds, "skyHistoryWeight"), fields[5] == "1" ? 0.83f : 0f);
                    int frame = Uniform(clouds, "skyFrame");
                    TimeHorizonDraws(fields[0] + " cloud" + suffix, cw, ch, i => glUniform1f(frame, i));
                    uint display = programs["display" + suffix];
                    setup(display);
                    LookTexture(display, "skyCloudBuffer", 9, history);
                    glUniform1f(Uniform(display, "skyCloudsEnabled"), 1);
                    TimeHorizonDraws(fields[0] + " sky display" + suffix, w, h);
                    if (!before) ProfileLookPost(programs, sources, fields[0], w, h, int.Parse(fields[7]), int.Parse(fields[8]),
                        float.Parse(fields[9], CultureInfo.InvariantCulture), readback);
                }
            }
        }
        Attach(readback);
        FullscreenProgram(programs["lookCurve"]);
        LookDraw(7, 1);
        SaveFloatPixels(Path.Combine(sources, "lookCurve.bin"), 7, 1);
        CheckGl("Daylight profile");
    }

    static uint LookExposure(Dictionary<string, uint> programs, uint scene, int meterSize, float twilight,
                             float golden, string timing = null, float night = 0, string exposurePass = "lookExposure",
                             bool measureCoverage = false)
    {
        uint exposure = FloatTexture(13, 1, 1);
        uint meter = FloatTexture(14, meterSize, meterSize);
        uint program = programs[measureCoverage ? "lookGoldenMeter" : "lookMeter"];
        FullscreenProgram(program);
        glUniform1i(Uniform(program, "uMeasureCoverage"), measureCoverage ? 1 : 0);
        LookTexture(program, "tColor", 0, scene);
        glUniform2f(Uniform(program, "uCell"), 1f/meterSize, 1f/meterSize);
        Attach(meter);
        if (timing != null) TimeHorizonDraws(timing + " meter", meterSize, meterSize);
        else LookDraw(meterSize, meterSize);
        while (meterSize > 1)
        {
            meterSize /= 4;
            uint smaller = FloatTexture(14, meterSize, meterSize);
            program = programs["lookReduce"];
            FullscreenProgram(program);
            LookTexture(program, "tColor", 0, meter);
            Attach(smaller);
            LookDraw(meterSize, meterSize);
            meter = smaller;
        }
        program = programs[exposurePass];
        FullscreenProgram(program);
        LookTexture(program, "tMeter", 0, meter);
        glUniform1f(Uniform(program, "uTwilight"), twilight);
        glUniform1f(Uniform(program, "uGolden"), golden);
        glUniform1f(Uniform(program, "uNight"), night);
        Attach(exposure);
        LookDraw(1, 1);
        return exposure;
    }

    static void ProfileFacades(Dictionary<string, uint> programs, string sources,
                               Dictionary<string, float[]> uniforms, Action<uint> setup, uint readback)
    {
        const int width = 160, height = 90;
        uint surface = FloatTexture(11, 2, 1);
        uint scene = FloatTexture(11, width, height);
        foreach (var suffix in uniforms.ContainsKey("facadeBeamBefore") ? new[] { "Before", "" } : new[] { "" })
        {
            uint program = programs["facadeSurface"];
            setup(program);
            foreach (var key in new[] { "facadeBeam", "facadeHemi", "facadeEnvironment" })
                SetFloats(program, key, uniforms[key + suffix]);
            Attach(surface);
            LookDraw(2, 1);
            SaveFloatPixels(Path.Combine(sources, "facadeSurface" + suffix + ".bin"), 2, 1);
            foreach (bool shadow in new[] { false, true })
            {
                program = programs["facadeScene"];
                FullscreenProgram(program);
                LookTexture(program, "tSurfaces", 0, surface);
                glUniform1i(Uniform(program, "uShadowFrame"), shadow ? 1 : 0);
                Attach(scene);
                LookDraw(width, height);
                uint exposure = LookExposure(programs, scene, 64, uniforms["facadeTwilight"][0],
                    suffix == "" ? uniforms["facadeGolden"][0] : 0);

                program = programs["lookPost"];
                FullscreenProgram(program);
                LookTexture(program, "tColor", 0, scene);
                LookTexture(program, "tExposure", 13, exposure);
                glUniform1i(Uniform(program, "tLisbon"), 12);
                glUniform1f(Uniform(program, "uLutSize"), 32);
                foreach (var key in new[] { "uBloom", "uSharpen", "uVignette" })
                    glUniform1f(Uniform(program, key), 0);
                glUniform1i(Uniform(program, "uAutoExposure"), 1);
                glUniform1i(Uniform(program, "uTonemap"), 3);
                glUniform1i(Uniform(program, "uFilter"), 1);
                glUniform1i(Uniform(program, "uEncode"), 0);
                Attach(readback);
                LookDraw(width, height);
                SaveFloatPixels(Path.Combine(sources, "facade-" + (shadow ? "shadow" : "balanced") + suffix + ".bin"),
                    width, 1, height / 2);
            }
        }
    }

    static void ProfileLookPost(Dictionary<string, uint> programs, string sources, string quality,
                                int width, int height, int levels, int meterSize, float sharpen, uint readback)
    {
        uint scene = FloatTexture(11, width, height);
        uint program = programs["lookInput"];
        FullscreenProgram(program);
        glUniform2f(Uniform(program, "uSize"), width, height);
        Attach(scene);
        LookDraw(width, height);

        uint exposure = LookExposure(programs, scene, meterSize, 1, 0, quality);
        var down = new uint[levels];
        var sizes = new int[levels, 2];
        int w = width, h = height;
        uint source = scene;
        for (int i = 0; i < levels; i++)
        {
            program = programs["lookBloomDown"];
            FullscreenProgram(program);
            LookTexture(program, "tColor", 0, source);
            LookTexture(program, "tExposure", 13, exposure);
            glUniform1i(Uniform(program, "uPrefilter"), i == 0 ? 1 : 0);
            glUniform1i(Uniform(program, "uAutoExposure"), i == 0 ? 1 : 0);
            glUniform2f(Uniform(program, "uPixel"), 1f/w, 1f/h);
            w = Math.Max(1,w / 2);
            h = Math.Max(1,h / 2);
            sizes[i, 0] = w;
            sizes[i, 1] = h;
            source = down[i] = FloatTexture(14, w, h);
            Attach(source);
            TimeHorizonDraws(quality + " bloom down " + i, w, h);
        }
        for (int i = levels - 2; i >= 0; i--)
        {
            program = programs["lookBloomUp"];
            FullscreenProgram(program);
            LookTexture(program, "tColor", 0, down[i]);
            LookTexture(program, "tSmall", 14, source);
            glUniform2f(Uniform(program, "uPixel"), 1f/w, 1f/h);
            w = sizes[i, 0];
            h = sizes[i, 1];
            source = FloatTexture(15, w, h);
            Attach(source);
            TimeHorizonDraws(quality + " bloom up " + i, w, h);
        }

        program = programs["lookPost"];
        FullscreenProgram(program);
        LookTexture(program, "tColor", 0, scene);
        LookTexture(program, "tBloom", 14, source);
        LookTexture(program, "tExposure", 13, exposure);
        glUniform1i(Uniform(program, "tLisbon"), 12);
        glUniform1f(Uniform(program, "uLutSize"), 32);
        glUniform1f(Uniform(program, "uBloom"), 0.10f);
        glUniform2f(Uniform(program, "uPixel"), 1f/width, 1f/height);
        glUniform1f(Uniform(program, "uSharpen"), sharpen);
        glUniform1f(Uniform(program, "uVignette"), 0.12f);
        glUniform1i(Uniform(program, "uAutoExposure"), 1);
        glUniform1i(Uniform(program, "uTonemap"), 3);
        glUniform1i(Uniform(program, "uFilter"), 1);
        glUniform1i(Uniform(program, "uEncode"), 1);
        Attach(readback);
        TimeHorizonDraws(quality + " filmic display", LookWidth, LookHeight);
        if (quality == "high")
        {
            var path = Path.Combine(sources, "lookPost.bin");
            glUniform1f(Uniform(program, "uBloom"), 0);
            LookDraw(LookWidth, LookHeight);
            SaveFloatPixels(path, LookWidth, 1, LookHeight/2);
            glUniform1f(Uniform(program, "uBloom"), 0.10f);
            LookDraw(LookWidth, LookHeight);
            SaveFloatPixels(path, LookWidth, 1, LookHeight/2, true);
        }
    }
}
