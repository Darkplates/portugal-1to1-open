using System;
using System.Collections.Generic;
using System.IO;

public static partial class SkyAngleSmoke
{
    public static void RunTwilightClouds(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false,
            ProfileTwilightClouds);
    }

    static void ProfileTwilightClouds(Dictionary<string, uint> programs, string sources)
    {
        const int width = 1280, height = 720;
        uint framebuffer;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        NightBuffer(new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 });
        Texture3D(1, 40, File.ReadAllBytes(Path.Combine(sources, "shape.rgba")));
        Texture3D(2, 28, File.ReadAllBytes(Path.Combine(sources, "detail.rgba")));
        Texture2D(3, 128, 128, File.ReadAllBytes(Path.Combine(sources, "weather.rgba")));
        NoiseMipmaps(true, true);

        uint transmittance = FloatTexture(0, 256, 64);
        uint multi = FloatTexture(4, 32, 32);
        uint skyView = FloatTexture(8, 192, 108);
        uint aerial = FloatTexture(6, 256, 140);
        uint frame = FloatTexture(7, width, height, false, true);
        var cloud = new[] { FloatTexture(5, width/4, height/4), FloatTexture(9, width/4, height/4) };
        var cases = File.ReadAllLines(Path.Combine(sources, "poses.txt"));
        var shaders = new[] { "Before", "After" };
        foreach (string pose in cases)
        {
            string path = Path.Combine(sources, pose);
            var uniforms = NightUniforms(path + ".txt");
            Action<uint> setup = program => {
                FullscreenProgram(program);
                SetNightUniforms(program, uniforms);
            };
            Action<string, uint, int, int> pass = (name, target, w, h) => {
                Attach(target);
                setup(programs[name]);
                LookDraw(w, h);
            };
            pass("transmittance", transmittance, 256, 64);
            pass("multiscatter", multi, 32, 32);
            pass("skyView", skyView, 192, 108);
            pass("aerial", aerial, 256, 140);

            foreach (string suffix in shaders)
            {
                uint clouds = programs["clouds" + suffix], display = programs["display" + suffix];
                setup(clouds);
                glUniform1i(Uniform(clouds, "skySteps"), 18);
                glUniform1i(Uniform(clouds, "skyLightSteps"), 3);
                for (int i = 0; i < 16; i++)
                {
                    int write = i % 2;
                    Attach(cloud[write]);
                    LookTexture(clouds, "skyHistory", 5, cloud[1-write]);
                    glUniform1f(Uniform(clouds, "skyFrame"), i);
                    glUniform1f(Uniform(clouds, "skyHistoryWeight"), i == 0 ? 0f : 0.83f);
                    LookDraw(width/4, height/4);
                }
                SaveFloatPixels(path + "-cloud" + suffix + ".bin", width/4, height/4);

                Attach(frame);
                setup(display);
                LookTexture(display, "skyCloudBuffer", 9, cloud[1]);
                glUniform1f(Uniform(display, "skyCloudsEnabled"), 1);
                LookDraw(width, height);
                SaveFloatPixels(path + "-display" + suffix + ".bin", width, height);
                if (suffix == "Before")
                {
                    glUniform1f(Uniform(display, "skyCloudsEnabled"), 0);
                    LookDraw(width, height);
                    SaveFloatPixels(path + "-clearBefore.bin", width, height);
                }

                if (pose.EndsWith("-15") || pose == "n-evora-21.5" || pose.Contains("-front-") || pose.Contains("-storm-"))
                {
                    uint timedCloud = FloatTexture(12, width/4, height/4);
                    Attach(timedCloud);
                    setup(clouds);
                    TimeHorizonDraws(pose + " clouds" + suffix, width/4, height/4,
                        i => glUniform1f(Uniform(clouds, "skyFrame"), i));
                    glDeleteTextures(1, ref timedCloud);
                    Attach(frame);
                    setup(display);
                    glUniform1f(Uniform(display, "skyCloudsEnabled"), 1);
                    TimeHorizonDraws(pose + " display" + suffix, width, height);
                }
            }
            CheckGl("Twilight cloud profile " + pose);
        }
    }
}
