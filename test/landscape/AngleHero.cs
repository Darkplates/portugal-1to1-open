using System;
using System.Globalization;
using System.IO;

public static partial class SkyAngleSmoke
{
    public static void RunHero(string angleDirectory, string sources)
    {
        System.Threading.Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture;
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, (programs, directory) => {
            const int width = 1280, height = 720;
            uint frame, depth;
            glGenFramebuffers(1, out frame);
            glBindFramebuffer(0x8D40, frame);
            Attach(FloatTexture(7, width, height, false, true));
            glGenRenderbuffers(1, out depth);
            glBindRenderbuffer(0x8D41, depth);
            glRenderbufferStorage(0x8D41, 0x81A6, width, height);
            glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, depth);
            if (glCheckFramebufferStatus(0x8D40) != 0x8CD5) throw new InvalidOperationException("Hero framebuffer incomplete");
            glEnable(0x0B71);
            glClearColor(0, 0, 0, 0);
            glViewport(0, 0, width, height);
            foreach (string pose in Directory.GetFiles(directory, "*.hero")) {
                var name = Path.GetFileNameWithoutExtension(pose);
                var ground = new DetailTile[2][];
                var faces = new DetailTile[2][];
                var scatter = new CanopyBatch[2][];
                using (var stream = new BinaryReader(File.OpenRead(pose))) {
                    var view = ReadDetailFloats(stream, 16);
                    var projection = ReadDetailFloats(stream, 16);
                    var light = ReadDetailFloats(stream, 15);
                    float season = stream.ReadSingle();
                    try {
                        for (int v = 0; v < 2; v++) {
                            ground[v] = new DetailTile[stream.ReadInt32()];
                            for (int i = 0; i < ground[v].Length; i++) ground[v][i] = new DetailTile(stream, true);
                            faces[v] = new DetailTile[stream.ReadInt32()];
                            for (int i = 0; i < faces[v].Length; i++) faces[v][i] = new DetailTile(stream, true);
                            scatter[v] = new CanopyBatch[stream.ReadInt32()];
                            for (int i = 0; i < scatter[v].Length; i++) scatter[v][i] = new CanopyBatch(stream, true);
                        }
                        int mode = 1;
                        Action<uint> configure = program => {
                            glUseProgram(program);
                            glUniformMatrix4fv(Uniform(program, "viewMatrix"), 1, 0, view);
                            glUniformMatrix4fv(Uniform(program, "projectionMatrix"), 1, 0, projection);
                            glUniform1f(Uniform(program, "lsSeason"), season);
                            glUniform1f(Uniform(program, "lsQuality"), 2);
                            glUniform1i(Uniform(program, "testMode"), mode);
                            glUniform3f(Uniform(program, "testSun"), light[0], light[1], light[2]);
                            glUniform3f(Uniform(program, "lsSunDirection"), light[3], light[4], light[5]);
                            glUniform3f(Uniform(program, "testBeam"), light[6], light[7], light[8]);
                            glUniform3f(Uniform(program, "testSky"), light[9], light[10], light[11]);
                            glUniform3f(Uniform(program, "testBounce"), light[12], light[13], light[14]);
                        };
                        Action<int> draw = version => {
                            glClear(0x4100);
                            string id = version == 0 ? "-old" : "-new";
                            uint terrain = programs["ground" + id];
                            uint cliff = programs[(name == "d52-espichel" || name == "d26-d32-sagres" ? "limestone" : "cliff") + id];
                            configure(terrain);
                            foreach (var tile in ground[version]) tile.Draw(terrain, 0, 1, 0);
                            if (faces[version].Length > 0) configure(cliff);
                            foreach (var face in faces[version]) face.Draw(cliff, 0, 1, 0);
                            if (mode == 5 || mode == 8) return;
                            uint previous = 0;
                            foreach (var batch in scatter[version]) {
                                uint program = programs[(batch.ScrubProgram ? "scrub" : "scatter") + id];
                                if (previous != program) configure(program);
                                batch.Draw(program);
                                previous = program;
                            }
                        };
                        for (int v = 0; v < 2; v++) {
                            mode = 1; draw(v);
                            SaveFloatPixels(Path.Combine(directory, name + "-" + v + ".rgba"), width, height);
                            mode = 3; draw(v);
                            SaveFloatPixels(Path.Combine(directory, name + "-" + v + "-mask.rgba"), width, height);
                            if (name.StartsWith("arrabida") || name == "cabo-girao") {
                                mode = 5; draw(v);
                                SaveFloatPixels(Path.Combine(directory, name + "-" + v + "-surface.rgba"), width, height);
                            }
                            if (name == "braganca-cidadela-eye") {
                                mode = 6; draw(v);
                                SaveFloatPixels(Path.Combine(directory, name + "-" + v + "-normals.rgba"), width, height);
                            }
                            if (name == "d52-espichel") {
                                mode = 8; draw(v);
                                SaveFloatPixels(Path.Combine(directory, name + "-" + v + "-pigment.rgba"), width, height);
                            }
                        }
                        mode = 1;
                        if (name == "arrabida-forest-15h") TimeDetail(name, _ => { }, draw);
                        CheckGl(name);
                    } finally {
                        foreach (var tiles in ground) if (tiles != null) foreach (var tile in tiles) if (tile != null) tile.Dispose();
                        foreach (var tiles in faces) if (tiles != null) foreach (var tile in tiles) if (tile != null) tile.Dispose();
                        foreach (var batches in scatter) if (batches != null) foreach (var batch in batches) if (batch != null) batch.Dispose();
                    }
                }
            }
        });
    }
}
