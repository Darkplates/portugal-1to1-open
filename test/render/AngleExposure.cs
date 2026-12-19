using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;

public static partial class SkyAngleSmoke
{
    public static void RunExposure(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, ProfileExposure);
    }

    static void ClearExposureTexture(uint texture, float value)
    {
        Attach(texture);
        glClearColor(value, 0, 0, 1);
        glClear(0x4000);
    }

    static void ExposureDraw(uint program, uint meter, uint previous, uint output,
                             float dt, bool valid, float night, float twilight, float golden)
    {
        FullscreenProgram(program);
        LookTexture(program, "tMeter", 0, meter);
        LookTexture(program, "tPrevious", 1, previous);
        glUniform1f(Uniform(program, "uDt"), dt);
        glUniform1i(Uniform(program, "uExposureValid"), valid ? 1 : 0);
        glUniform1f(Uniform(program, "uNight"), night);
        glUniform1f(Uniform(program, "uTwilight"), twilight);
        glUniform1f(Uniform(program, "uGolden"), golden);
        Attach(output);
        LookDraw(1, 1);
    }

    static float ExposureValue(uint texture, string sources)
    {
        Attach(texture);
        string path = Path.Combine(sources, "exposure.bin");
        SaveFloatPixels(path, 1, 1);
        return BitConverter.ToSingle(File.ReadAllBytes(path), 0);
    }

    static void ExposureAtmosphere(Dictionary<string, uint> programs, string sources)
    {
        Texture3D(1, 40, File.ReadAllBytes(Path.Combine(sources, "shape.rgba")));
        Texture3D(2, 28, File.ReadAllBytes(Path.Combine(sources, "detail.rgba")));
        Texture2D(3, 128, 128, File.ReadAllBytes(Path.Combine(sources, "weather.rgba")));
        NoiseMipmaps(true, true);
        uint shadow = FloatTexture(4, 192, 192);
        uint trans = FloatTexture(6, 256, 64), multi = FloatTexture(7, 32, 32), aerial = FloatTexture(8, 256, 32);
        uint samples = FloatTexture(9, 3, 1, false, true);
        for (int i = 0; File.Exists(Path.Combine(sources, "air-" + i + ".txt")); i++)
        {
            var setup = LookUniforms(Path.Combine(sources, "air-" + i + ".txt"));
            foreach (var target in new[] {
                new uint[] {shadow, 192, 192}, new uint[] {trans, 256, 64},
                new uint[] {multi, 32, 32}, new uint[] {aerial, 256, 32}, new uint[] {samples, 3, 1},
            })
            {
                string pass = target[0] == shadow ? "cloudShadow" : target[0] == trans ? "transmittance" :
                    target[0] == multi ? "multiscatter" : target[0] == aerial ? "aerial" : "aerialSamples";
                uint program = programs[pass];
                FullscreenProgram(program);
                foreach (var uniform in setup) SetFloats(program, uniform.Key, uniform.Value);
                glUniform1i(Uniform(program, "skyShapeNoise"), 1);
                glUniform1i(Uniform(program, "skyDetailNoise"), 2);
                glUniform1i(Uniform(program, "skyCumulusShape"), 1);
                glUniform1i(Uniform(program, "skyCumulusDetail"), 2);
                glUniform1i(Uniform(program, "skyWeatherMap"), 3);
                glUniform1i(Uniform(program, "tTransmittance"), 6);
                glUniform1i(Uniform(program, "tSkyMulti"), 7);
                glUniform1i(Uniform(program, "tAerial"), 8);
                Attach(target[0]);
                LookDraw((int)target[1], (int)target[2]);
                if (target[0] == shadow)
                {
                    SaveFloatPixels(Path.Combine(sources, "shadow-" + i + ".bin"), 192, 192);
                    glUniform1f(Uniform(program, "skyGoldenCloud"), 0);
                    LookDraw(192, 192);
                    SaveFloatPixels(Path.Combine(sources, "shadow-before-" + i + ".bin"), 192, 192);
                }
                if (target[0] == samples) SaveFloatPixels(Path.Combine(sources, "aerial-" + i + ".bin"), 3, 1);
            }
        }
    }

    static void ProfileExposure(Dictionary<string, uint> programs, string sources)
    {
        uint framebuffer, triangle;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60), new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        uint input = programs["exposureInput"], exposurePass = programs["lookExposure"];
        uint previous = FloatTexture(1, 1, 1), exposure = FloatTexture(2, 1, 1);
        uint badMeter = FloatTexture(3, 1, 1);
        ClearExposureTexture(previous, 0.25f);
        for (int probe = 0; probe < 4; probe++)
        {
            FullscreenProgram(input);
            glUniform1i(Uniform(input, "uProbe"), probe);
            Attach(badMeter);
            LookDraw(1, 1);
            for (int valid = 0; valid < 2; valid++)
            {
                ExposureDraw(exposurePass, badMeter, previous, exposure, 0.25f, valid != 0, 0, 1, 1);
                Console.WriteLine("meter {0} history {1} EV {2}", probe, valid,
                    ExposureValue(exposure, sources).ToString(CultureInfo.InvariantCulture));
            }
        }
        // A non-finite previous value must admit a valid target on this very draw.
        FullscreenProgram(input);
        glUniform1i(Uniform(input, "uProbe"), 1);
        Attach(previous);
        LookDraw(1, 1);
        glUniform1i(Uniform(input, "uProbe"), 3);
        Attach(badMeter);
        LookDraw(1, 1);
        ExposureDraw(exposurePass, badMeter, previous, exposure, 0, true, 0, 1, 1);
        Console.WriteLine("recovered EV {0}", ExposureValue(exposure, sources).ToString(CultureInfo.InvariantCulture));
        FullscreenProgram(input);
        glUniform1i(Uniform(input, "uProbe"), 0);
        Attach(badMeter);
        LookDraw(1, 1);
        ExposureDraw(exposurePass, badMeter, previous, exposure, 0, false, 0, 1, 1);
        FullscreenProgram(input);
        glUniform1i(Uniform(input, "uProbe"), 3);
        Attach(badMeter);
        LookDraw(1, 1);
        ExposureDraw(exposurePass, badMeter, exposure, previous, 0, true, 0, 1, 1);
        Console.WriteLine("first valid meter EV {0}", ExposureValue(previous, sources).ToString(CultureInfo.InvariantCulture));

        const int width = 1280, height = 720;
        uint scene = FloatTexture(4, width, height), depth = FloatTexture(5, width, height);
        uint coverageMeter = FloatTexture(7, 1, 1);
        uint coverageProgram = programs["lookMeter"];
        Attach(scene);
        glClearColor(0.75f, 0.75f, 0.75f, 1);
        glClear(0x4000);
        foreach (float depthValue in new[] { 1f, 0.5f })
        {
            ClearExposureTexture(depth, depthValue);
            FullscreenProgram(coverageProgram);
            glUniform1i(Uniform(coverageProgram, "uMeasureCoverage"), 1);
            LookTexture(coverageProgram, "tColor", 0, scene);
            LookTexture(coverageProgram, "tDepth", 5, depth);
            glUniform2f(Uniform(coverageProgram, "uCell"), 1, 1);
            Attach(coverageMeter);
            LookDraw(1, 1);
            ExposureDraw(exposurePass, coverageMeter, previous, exposure, 0, false, 0, 1, 1);
            Console.WriteLine("depth {0} EV {1}", depthValue.ToString(CultureInfo.InvariantCulture),
                ExposureValue(exposure, sources).ToString(CultureInfo.InvariantCulture));
        }
        for (int i = 0; File.Exists(Path.Combine(sources, "setup-" + i + ".txt")); i++)
        {
            var setup = LookUniforms(Path.Combine(sources, "setup-" + i + ".txt"));
            float night = setup["night"][0], twilight = setup["twilight"][0], golden = setup["golden"][0];
            uint meterProgram = programs["lookMeter"], reduce = programs["lookReduce"];
            int size = (int)setup["size"][0];
            FullscreenProgram(input);
            glUniform1i(Uniform(input, "uProbe"), 4);
            SetFloats(input, "uMedian", setup["median"]);
            SetFloats(input, "uWarm", setup["warm"]);
            Attach(scene);
            LookDraw(width, height);
            uint meter = FloatTexture(7, size, size);
            FullscreenProgram(meterProgram);
            glUniform1i(Uniform(meterProgram, "uMeasureCoverage"), 0);
            LookTexture(meterProgram, "tColor", 0, scene);
            glUniform2f(Uniform(meterProgram, "uCell"), 1f/size, 1f/size);
            Attach(meter);
            LookDraw(size, size);
            while (size > 1)
            {
                size /= 4;
                uint next = FloatTexture(7, size, size);
                FullscreenProgram(reduce);
                LookTexture(reduce, "tColor", 0, meter);
                Attach(next);
                LookDraw(size, size);
                meter = next;
            }
            float oldEV = 0, settledEV = 0;
            foreach (int cappedFrames in new[] { 1, 17 })
            {
                ClearExposureTexture(previous, -1);
                for (int frame = 0; frame < cappedFrames + 8; frame++)
                {
                    ExposureDraw(exposurePass, meter, previous, exposure, frame < cappedFrames ? 0.25f : 1f/30,
                        true, night, twilight, golden);
                    uint swap = exposure;
                    exposure = previous;
                    previous = swap;
                }
                float measured = ExposureValue(previous, sources);
                if (cappedFrames == 1) oldEV = measured;
                else settledEV = measured;
            }
            Console.WriteLine("scene {0}, old/settled EV {1}/{2}", i,
                oldEV.ToString("F3", CultureInfo.InvariantCulture), settledEV.ToString("F3", CultureInfo.InvariantCulture));
        }
        ExposureAtmosphere(programs, sources);
        CheckGl("Exposure profile");
    }
}
