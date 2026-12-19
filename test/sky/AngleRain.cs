using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glBlendFunc(uint source, uint destination);

    public static void RunRain(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, ProfileRain);
    }

    static void ProfileRain(Dictionary<string, uint> programs, string sources)
    {
        const int width = 1280, height = 720;
        var bytes = File.ReadAllBytes(Path.Combine(sources, "drops.bin"));
        var drops = new float[bytes.Length / 4];
        Buffer.BlockCopy(bytes, 0, drops, 0, bytes.Length);
        uint geometry, framebuffer;
        glGenBuffers(1, out geometry);
        glBindBuffer(0x8892, geometry);
        glBufferData(0x8892, new IntPtr(bytes.Length), drops, 0x88E4);
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        Attach(FloatTexture(7, width, height, false, true));
        glViewport(0, 0, width, height);
        glClearColor(0, 0, 0, 0);
        float focal = (float)(1 / Math.Tan(67 * Math.PI / 360));
        int legacyCount = 3000, streakCount = drops.Length / 4;
        float[] rain = { 0.30f, 0.63f, 1, 0.63f, 0.63f };
        float[] night = { 0, 0, 0, 0.35f, 1 };
        Action<uint, float, float, float> setView = (program, altitude, pitch, yaw) =>
        {
            float c = (float)Math.Cos(pitch), s = (float)Math.Sin(pitch);
            float cy = (float)Math.Cos(yaw), sy = (float)Math.Sin(yaw);
            glUniformMatrix4fv(Uniform(program, "viewMatrix"), 1, 0,
                new float[] { cy,sy*s,sy*c,0, 0,c,-s,0, -sy,cy*s,cy*c,0, 0,-altitude*c,altitude*s,1 });
            glUniform3f(Uniform(program, "cameraPosition"), 0, altitude, 0);
        };
        Action<uint, int> setProjection = (program, viewportHeight) =>
        {
            glUniformMatrix4fv(Uniform(program, "projectionMatrix"), 1, 0,
                new float[] { focal * height / width,0,0,0, 0,focal,0,0, 0,0,-1.002f,-1, 0,0,-0.2f,0 });
            glUniform1f(Uniform(program, "skyRainViewportHeight"), viewportHeight);
        };
        Action<uint> setup = program =>
        {
            glBindBuffer(0x8892, geometry);
            glUseProgram(program);
            uint position = (uint)glGetAttribLocation(program, "position"), rank = (uint)glGetAttribLocation(program, "aDrop");
            glEnableVertexAttribArray(position);
            glEnableVertexAttribArray(rank);
            glVertexAttribPointer(position, 3, 0x1406, 0, 16, IntPtr.Zero);
            glVertexAttribPointer(rank, 1, 0x1406, 0, 16, new IntPtr(12));
            setView(program, 1.65f, 0, 0);
            setProjection(program, height);
            glUniform3f(Uniform(program, "skyRainAnchor"), 0, 1.65f, 0);
            glUniform3f(Uniform(program, "skyDayRainAnchor"), 0, 1.65f, 0);
            glUniform3f(Uniform(program, "skyCloudAmbient"), 0.10f, 0.13f, 0.18f);
            glUniform2f(Uniform(program, "skyWindVelocity"), 12, 3);
            glUniform1f(Uniform(program, "skyPixelRatio"), 1);
            glUniform3f(Uniform(program, "skyFrozenAnchor"), 0, 1.65f, 0);
            glUniform2f(Uniform(program, "skyFrozenWind"), 6.7f, -3.2f);
            glUniform2f(Uniform(program, "skyFrozenClock"), 12.35f, 4.6f);
        };
        foreach (var name in new[] { "before", "after", "frozen" })
        {
            uint program = programs[name];
            setup(program);
            for (int i = 0; i < rain.Length; i++)
            {
                glUniform1f(Uniform(program, "skyRain"), rain[i]);
                glUniform1f(Uniform(program, "skyNight"), night[i]);
                glUniform2f(Uniform(program, "skyFrozenPhase"), i == 1 ? 0.65f : 0, i == 2 ? 1 : 0);
                glClear(0x4000);
                glDrawArrays(0, 0, legacyCount);
                CheckGl("Eye-height rain " + name);
                SaveFloatPixels(Path.Combine(sources, name + "-" + i + ".bin"), width, height);
                if (name == "after" && i == 4)
                {
                    int deck = Uniform(program, "skyWetDeck");
                    glUniform4f(deck, 0.023f, 0.013f, 0.010f, 0.9998f);
                    glClear(0x4000);
                    glDrawArrays(0, 0, legacyCount);
                    SaveFloatPixels(Path.Combine(sources, "wet-night.bin"), width, height);
                    glUniform4f(deck, 0, 0, 0, 0);
                }
            }
        }
        var paired = new[] { programs["after"], programs["frozen"] };
        TimePairedSnow("High 3,000 rain → snow points", side => {
            var program = paired[side];
            setup(program);
            glUniform1f(Uniform(program, "skyRain"), 1);
            glUniform1f(Uniform(program, "skyNight"), 0);
            glUniform2f(Uniform(program, "skyFrozenPhase"), 0, 1);
        }, () => glDrawArrays(0, 0, legacyCount));

        uint streak = programs["streak"];
        Action<uint> setAerial = program =>
        {
            setView(program, 180, -0.32f, 0);
            glUniform1f(Uniform(program, "skyRain"), 1);
            glUniform1f(Uniform(program, "skyNight"), 0);
            glUniform3f(Uniform(program, "skyRainAnchor"), 0, 180 % 58, 0);
            glUniform3f(Uniform(program, "skyDayRainAnchor"), 0, 180 % 30, 0);
            glUniform3f(Uniform(program, "skyStreakAnchor"), 0, 180 % 42, 0);
        };
        setup(programs["after"]);
        setAerial(programs["after"]);
        glClear(0x4000);
        glDrawArrays(0, 0, legacyCount);
        SaveFloatPixels(Path.Combine(sources, "after-aerial.bin"), width, height);

        setup(streak);
        glUniform1f(Uniform(streak, "skyRainStreakBlend"), 1);
        glUniform1f(Uniform(streak, "skyStreakMaxSize"), 64);
        string[] labels = { "drizzle", "front", "storm", "aerial" };
        for (int i = 0; i < labels.Length; i++)
        {
            float altitude = i == 3 ? 180 : 1.65f;
            setView(streak, altitude, i == 3 ? -0.32f : 0, 0);
            glUniform3f(Uniform(streak, "skyStreakAnchor"), 0, altitude % 42, 0);
            glUniform1f(Uniform(streak, "skyStreakRate"), rain[Math.Min(i, 2)]);
            glClear(0x4000);
            glDrawArrays(0, 0, streakCount);
            SaveFloatPixels(Path.Combine(sources, "streak-" + labels[i] + ".bin"), width, height);
        }
        setView(streak, 1.65f, 0, 0);
        glUniform2f(Uniform(streak, "skyWindVelocity"), 0, 0);
        foreach (float depth in new[] { 6f, 18f })
        {
            glUniform3f(Uniform(streak, "skyStreakAnchor"), drops[0] * 58, drops[1] * 42, drops[2] * 58 + depth);
            glClear(0x4000);
            glDrawArrays(0, 0, 1);
            SaveFloatPixels(Path.Combine(sources, depth == 6 ? "streak-near.bin" : "streak-far.bin"), width, height);
        }

        Attach(FloatTexture(8, 2560, 1440, false));
        glViewport(0, 0, 2560, 1440);
        glEnable(0x0BE2);
        glBlendFunc(0x0302, 0x0303);
        int count = 0;
        TimePairedSnow("High 1440p storm rain: " + legacyCount + " legacy to " + streakCount + " exposure streaks", side => {
            uint program = side == 0 ? programs["after"] : streak;
            count = side == 0 ? legacyCount : streakCount;
            setup(program);
            setAerial(program);
            setProjection(program, 1440);
        }, () => glDrawArrays(0, 0, count));
        glDisable(0x0BE2);
        CheckGl("Blended 1440p rain profiling");
        ProfileRainOnSurfaces(programs, sources, width, height, legacyCount, streakCount, setup, setView);
        ProfileLampRain(programs, sources, width, height, legacyCount, setup, setView, setProjection);
    }

    static void ProfileLampRain(Dictionary<string, uint> programs, string sources, int width, int height,
        int legacyCount, Action<uint> setup, Action<uint, float, float, float> setView,
        Action<uint, int> setProjection)
    {
        uint lampRain = programs["lampRain"], lampGeometry = programs["lampGeometry"], legacy = programs["after"];
        var fixture = File.ReadAllBytes(Path.Combine(sources, "rossio.bin"));
        var weather = new float[fixture.Length / 4];
        Buffer.BlockCopy(fixture, 0, weather, 0, fixture.Length);
        int lampPoints = (int)weather[0];
        float fallStep = weather[1];
        Action<uint, int> prepare = (program, preset) => {
            int offset = 2 + preset * 6;
            float eye = weather[offset], rate = weather[offset + 3];
            setup(program);
            setView(program, eye, weather[offset + 1], weather[offset + 2]);
            glUniform2f(Uniform(program, "skyWindVelocity"), weather[offset + 4], weather[offset + 5]);
            glUniform1f(Uniform(program, "skyLampRainBlend"), 1);
            glUniform1f(Uniform(program, "skyNight"), 1);
            glUniform1f(Uniform(program, "skyRain"), rate);
            glUniform1f(Uniform(program, "skyStreakRate"), rate);
            glUniform1f(Uniform(program, "skyStreakMaxSize"), 64);
            glUniform3f(Uniform(program, "skyStreakAnchor"), 19.7f, eye, 13.4f);
            glUniform2f(Uniform(program, "skyStreakWind"), 11.8f, 6.3f);
            glUniform3f(Uniform(program, "skyRainAnchor"), 20.7f, eye, 28.1f);
            // A Rossio fixture beyond the old camera-centred rain volume.
            glUniform4f(Uniform(program, "nightLampHeads[0]"), 27.3748f, 17.7006f, -70.8928f, 1);
            glUniform3f(Uniform(program, "nightLampBeams[0]"), 0, 0, 3.13f);
        };
        uint scene = FloatTexture(7, width, height, false, true);
        uint geometrySamples = FloatTexture(9, lampPoints, 1, false, true);
        Attach(scene);
        glViewport(0, 0, width, height);
        glClearColor(0.016f, 0.014f, 0.012f, 1);
        glEnable(0x0BE2);
        glBlendFunc(0x0302, 0x0303);
        for (int preset = 0; preset < 2; preset++)
        {
            for (int frame = 0; frame < 3; frame++)
            {
                float clock = (398 + frame) / 30f;
                float fall = RainWrap(clock * fallStep, 8);
                for (int side = 0; side < 2; side++)
                {
                    glClear(0x4000);
                    prepare(legacy, preset);
                    glUniform1f(Uniform(legacy, "skyDropClock"), RainWrap(clock * 26, 58));
                    glDrawArrays(0, 0, legacyCount);
                    prepare(lampRain, preset);
                    glUniform1i(Uniform(lampRain, "nightLampCount"), side);
                    glUniform1f(Uniform(lampRain, "skyStreakFall"), fall);
                    glDrawArrays(0, 0, lampPoints);
                    CheckGl("Lamp-lit rain");
                    SaveFloatPixels(Path.Combine(sources, "lamp-" + preset + "-" + frame + "-" + side + ".bin"), width, height);
                }
                if (preset == 1)
                {
                    Attach(geometrySamples);
                    glViewport(0, 0, lampPoints, 1);
                    glDisable(0x0BE2);
                    glClearColor(0, 0, 0, 0);
                    glClear(0x4000);
                    prepare(lampGeometry, preset);
                    glUniform1i(Uniform(lampGeometry, "nightLampCount"), 1);
                    glUniform1f(Uniform(lampGeometry, "skyStreakFall"), fall);
                    glDrawArrays(0, 0, lampPoints);
                    SaveFloatPixels(Path.Combine(sources, "lamp-geometry-" + frame + ".bin"), lampPoints, 1);
                    Attach(scene);
                    glViewport(0, 0, width, height);
                    glEnable(0x0BE2);
                    glClearColor(0.016f, 0.014f, 0.012f, 1);
                }
            }
        }

        // View the same drop from opposite sides, at matched distance and elevation.
        prepare(lampRain, 1);
        uint singleDrop;
        glGenBuffers(1, out singleDrop);
        glBindBuffer(0x8892, singleDrop);
        glBufferData(0x8892, new IntPtr(16), new[] { 0.5f, 0.15f, 0.72f, 0f }, 0x88E4);
        glVertexAttribPointer((uint)glGetAttribLocation(lampRain, "position"), 3, 0x1406, 0, 16, IntPtr.Zero);
        glVertexAttribPointer((uint)glGetAttribLocation(lampRain, "aDrop"), 1, 0x1406, 0, 16, new IntPtr(12));
        glUniform1i(Uniform(lampRain, "nightLampCount"), 1);
        glUniform1f(Uniform(lampRain, "skyStreakFall"), 0);
        glUniform2f(Uniform(lampRain, "skyWindVelocity"), 0, 0);
        glClearColor(0, 0, 0, 0);
        for (int side = 0; side < 2; side++)
        {
            setView(lampRain, 10f, 0, side == 0 ? 0f : (float)Math.PI);
            glUniform4f(Uniform(lampRain, "nightLampHeads[0]"), 0, 11.02f, (side == 0 ? -20f : 20f) - 1.144f, 1);
            glClear(0x4000);
            glDrawArrays(0, 0, 1);
            SaveFloatPixels(Path.Combine(sources, side == 0 ? "lamp-backlit.bin" : "lamp-frontlit.bin"), width, height);
        }

        Attach(FloatTexture(8, 2560, 1440, false));
        glViewport(0, 0, 2560, 1440);
        prepare(lampRain, 1);
        setProjection(lampRain, 1440);
        for (int i = 1; i < 12; i++)
        {
            glUniform4f(Uniform(lampRain, "nightLampHeads[" + i + "]"), (i % 5 - 2) * 10, 14.23f, -5 - i * 4, 1);
            glUniform3f(Uniform(lampRain, "nightLampBeams[" + i + "]"), 0, 0, 3.56f);
        }
        TimePairedSnow("High 1440p incremental lamp rain layer (12 cones)", side =>
            glUniform1i(Uniform(lampRain, "nightLampCount"), side * 12),
            () => glDrawArrays(0, 0, 12 * lampPoints));
        glDisable(0x0BE2);
        glClearColor(0, 0, 0, 0);
    }

    static float RainWrap(float value, float period)
    {
        return (value % period + period) % period;
    }

    static void ProfileRainOnSurfaces(Dictionary<string, uint> programs, string sources, int width, int height,
        int legacyCount, int streakCount, Action<uint> setup, Action<uint, float, float, float> setView)
    {
        var fixture = File.ReadAllBytes(Path.Combine(sources, "sites.bin"));
        var sites = new float[fixture.Length / 4];
        Buffer.BlockCopy(fixture, 0, sites, 0, fixture.Length);
        float span = sites[0], volumeHeight = sites[1], fallStep = sites[2], drift = sites[3];
        const int stride = 28, atlasHeight = 32;
        uint triangle;
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60), new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        uint trans = FloatTexture(0, 256, 64), multi = FloatTexture(1, 32, 32);
        uint aerial = FloatTexture(2, 256, atlasHeight), hdr = FloatTexture(3, width, height);
        uint capture = FloatTexture(4, width, height);
        uint background = programs["rainBackground"], tone = programs["rainTone"];

        Action<uint, uint, int, int> fullscreen = (program, target, w, h) => {
            glBindBuffer(0x8892, triangle);
            FullscreenProgram(program);
            Attach(target);
            glViewport(0, 0, w, h);
        };
        for (int site = 0, i = 4; i < sites.Length; site++, i += stride)
        {
            bool night = site == 3;
            float h = sites[i], pitch = sites[i+1], yaw = sites[i+2], e = sites[i+3], s = sites[i+4];
            float rain = sites[i+5], haze = sites[i+6], fog = sites[i+7], ceiling = sites[i+8];
            float darkening = sites[i+9], clock = sites[i+27];
            Func<int, float[]> vec3 = j => new[] { sites[i+j], sites[i+j+1], sites[i+j+2] };
            if (!night)
            {
                uint transProgram = programs["rainTransmittance"], multiProgram = programs["rainMultiple"];
                fullscreen(transProgram, trans, 256, 64);
                glUniform1f(Uniform(transProgram, "skyHaze"), haze);
                glDrawArrays(4, 0, 3);
                fullscreen(multiProgram, multi, 32, 32);
                glUniform1f(Uniform(multiProgram, "skyHaze"), haze);
                glUniform1i(Uniform(multiProgram, "tTransmittance"), 0);
                glDrawArrays(4, 0, 3);
            }

            string[] layers = night ? new[] { "base", "before", "rain" } :
                site == 2 ? new[] { "base", "rain" } : new[] { "base", "haze", "rain", "rain-next", "rain-later" };
            foreach (string layer in layers)
            {
                if (!night)
                {
                    uint program = programs["rainAerial"];
                    fullscreen(program, aerial, 256, atlasHeight);
                    glUniform1i(Uniform(program, "tTransmittance"), 0);
                    glUniform1i(Uniform(program, "tSkyMulti"), 1);
                    glUniform1f(Uniform(program, "skyHaze"), haze);
                    glUniform1f(Uniform(program, "skyObserver"), Math.Max(5, h) * 0.001f);
                    glUniform1f(Uniform(program, "skyDeckDarkening"), darkening);
                    SetFloats(program, "uSunDir", vec3(20));
                    glUniform4f(Uniform(program, "skyRainHaze"), sites[i+16], sites[i+17], sites[i+18],
                        layer == "base" ? 0 : sites[i+19]);
                    glDrawArrays(4, 0, 3);
                }

                fullscreen(background, hdr, width, height);
                glUniform1i(Uniform(background, "tAerialPerspective"), 2);
                glUniform1i(Uniform(background, "skySite"), site);
                glUniform1f(Uniform(background, "skyEye"), h);
                glUniform1f(Uniform(background, "skyBaseFog"), fog);
                glUniform1f(Uniform(background, "skyCeiling"), ceiling);
                SetFloats(background, "uSunDir", vec3(20));
                SetFloats(background, "uFogColor", vec3(13));
                glDrawArrays(4, 0, 3);

                if (layer.StartsWith("rain", StringComparison.Ordinal) || layer == "before")
                {
                    float frameClock = clock + (layer == "rain-next" ? 1f / 30 : layer == "rain-later" ? 2f / 30 : 0);
                    uint points = programs[night ? (layer == "before" ? "preW196" : "after") : "streak"];
                    setup(points);
                    setView(points, h, pitch, yaw);
                    SetFloats(points, "skyCloudAmbient", vec3(10));
                    glUniform1f(Uniform(points, "skyRain"), rain);
                    glUniform1f(Uniform(points, "skyNight"), night ? 1 : 0);
                    glUniform1f(Uniform(points, "skyRainStreakBlend"), night ? 0 : 1);
                    glUniform1f(Uniform(points, "skyTime"), frameClock);
                    glUniform1f(Uniform(points, "skyRainFloor"), site == 0 ? h - 1.65f : 0);
                    glUniform2f(Uniform(points, "skyWindVelocity"), sites[i+23], sites[i+24]);
                    glUniform3f(Uniform(points, "skyRainAnchor"), RainWrap(e,82), RainWrap(h,58), RainWrap(s,82));
                    glUniform2f(Uniform(points, "skyWindOffset"), RainWrap(sites[i+25],82), RainWrap(sites[i+26],82));
                    glUniform1f(Uniform(points, "skyDropClock"), RainWrap(clock * 26,58));
                    glUniform1f(Uniform(points, "skyStreakMaxSize"), 64);
                    glUniform1f(Uniform(points, "skyStreakRate"), rain);
                    glUniform1f(Uniform(points, "skyStreakFall"), RainWrap(frameClock * fallStep, volumeHeight));
                    glUniform3f(Uniform(points, "skyStreakAnchor"), RainWrap(e,span), RainWrap(h,volumeHeight), RainWrap(s,span));
                    glUniform2f(Uniform(points, "skyStreakWind"), RainWrap(drift * sites[i+25],span), RainWrap(drift * sites[i+26],span));
                    glEnable(0x0BE2);
                    glBlendFunc(0x0302, 0x0303);
                    glDrawArrays(0, 0, night ? legacyCount : streakCount);
                    glDisable(0x0BE2);
                }

                fullscreen(tone, capture, width, height);
                glUniform1i(Uniform(tone, "tColor"), 3);
                glUniform1i(Uniform(tone, "tLisbon"), 5); // Distinct sampler type, unused in this probe.
                glUniform1i(Uniform(tone, "uTonemap"), night ? 0 : 3);
                glUniform1i(Uniform(tone, "uEncode"), 1);
                glDrawArrays(4, 0, 3);
                SaveFloatPixels(Path.Combine(sources, "surface-" + site + "-" + layer + ".bin"), width, height);
            }
        }
    }
}
