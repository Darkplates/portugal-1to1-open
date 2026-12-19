using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2")] static extern void glDrawElements(uint mode, int count, uint type, IntPtr offset);
    [DllImport("libGLESv2", EntryPoint = "glBufferData")]
    static extern void BufferBytes(uint target, IntPtr size, byte[] data, uint usage);

    sealed class CropTile
    {
        public uint Vertices, Indices, Mask;
        public int Count;
        public float[] Data;
    }

    public static void RunCrops(string angleDirectory, string sources, float[] seasons)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false,
            (programs, directory) => ProfileCrops(programs, directory, seasons));
    }

    static void ProfileCrops(Dictionary<string, uint> programs, string sources, float[] seasons)
    {
        uint triangle, framebuffer;
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60),
            new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        Attach(FloatTexture(7, 1280, 720, false, true));

        var paired = new[] { programs["baseline"], programs["crop"] };
        Action draw = () => glDrawArrays(4, 0, 3);
        foreach (string row in File.ReadAllLines(Path.Combine(sources, "surfaces.tsv")))
        {
            string[] fields = row.Split('\t');
            string name = fields[0];
            var data = new float[fields.Length - 1];
            for (int i = 0; i < data.Length; i++)
                data[i] = Single.Parse(fields[i + 1], CultureInfo.InvariantCulture);
            int side = (int)data[0];
            Texture2D(5, side, side, File.ReadAllBytes(Path.Combine(sources, name + ".rgba")));
            glTexParameteri(0x0DE1, 0x2800, 0x2600); // Nearest, as in the tile material
            glTexParameteri(0x0DE1, 0x2801, 0x2600);
            Action<uint, int> select = (program, season) =>
            {
                FullscreenProgram(program);
                glUniform1i(Uniform(program, "lsMask"), 5);
                glUniform1f(Uniform(program, "lsMaskEnabled"), 1);
                glUniform4f(Uniform(program, "lsTile"), data[1], data[2], data[3], data[4]);
                glUniform1f(Uniform(program, "lsZone"), data[5]);
                glUniform1f(Uniform(program, "testSlope"), data[6]);
                glUniform1f(Uniform(program, "testSide"), data[3]);
                glUniform1f(Uniform(program, "lsQuality"), 2);
                glUniform1f(Uniform(program, "lsSeason"), seasons[season]);
            };
            glViewport(0, 0, 256, 128);
            for (int day = 0; day < seasons.Length; day++)
                for (int version = 0; version < paired.Length; version++)
                {
                    select(paired[version], day);
                    draw();
                    SaveFloatPixels(Path.Combine(sources, name + "-" + day + "-" + version + ".bin"), 256, 128);
                }

            if (name == "terrace" || name == "montado")
            {
                glViewport(0, 0, 1280, 720);
                TimePairedSnow(name + " High, November", version => select(paired[version], 2), draw);
            }
        }

        uint probe = programs["handoff"];
        FullscreenProgram(probe);
        glUniform1f(Uniform(probe, "lsQuality"), 2);
        glViewport(0, 0, 256, 10);
        for (int day = 0; day < seasons.Length; day++)
        {
            glUniform1f(Uniform(probe, "lsSeason"), seasons[day]);
            draw();
            SaveFloatPixels(Path.Combine(sources, "handoff-" + day + ".bin"), 256, 10);
        }
        CheckGl("Crops and handoff readback");
        ProfileCropPoses(programs, sources, seasons);
    }

    static void ProfileCropPoses(Dictionary<string, uint> programs, string sources, float[] seasons)
    {
        const int width = 1280, height = 720;
        uint depth;
        glGenTextures(1, out depth);
        glActiveTexture(0x84C0 + 7);
        glBindTexture(0x0DE1, depth);
        glTexImage2D(0x0DE1, 0, 0x81A6, width, height, 0, 0x1902, 0x1405, null);
        glFramebufferTexture2D(0x8D40, 0x8D00, 0x0DE1, depth, 0);
        if (glCheckFramebufferStatus(0x8D40) != 0x8CD5)
            throw new InvalidOperationException("Crop pose framebuffer incomplete");
        foreach (string pose in new[] { "aerial", "road" })
        {
            if (File.Exists(Path.Combine(sources, pose + ".tsv")))
                ProfileCropPose(programs, sources, seasons, pose, width, height);
        }
    }

    static void ProfileCropPose(Dictionary<string, uint> programs, string sources, float[] seasons,
        string pose, int width, int height)
    {
        var tiles = new List<CropTile>();
        foreach (string row in File.ReadAllLines(Path.Combine(sources, pose + ".tsv")))
        {
            string[] fields = row.Split('\t');
            string path = Path.Combine(sources, fields[0]);
            var data = new float[fields.Length - 1];
            for (int i = 0; i < data.Length; i++)
                data[i] = Single.Parse(fields[i + 1], CultureInfo.InvariantCulture);
            int side = (int)data[0];
            var tile = new CropTile { Data = data };
            tile.Mask = Texture2D(5, side, side, File.ReadAllBytes(path + ".rgba"));
            glTexParameteri(0x0DE1, 0x2800, 0x2600);
            glTexParameteri(0x0DE1, 0x2801, 0x2600);
            byte[] vertices = File.ReadAllBytes(path + ".vertices");
            byte[] indices = File.ReadAllBytes(path + ".indices");
            glGenBuffers(1, out tile.Vertices);
            glGenBuffers(1, out tile.Indices);
            glBindBuffer(0x8892, tile.Vertices);
            BufferBytes(0x8892, new IntPtr(vertices.Length), vertices, 0x88E4);
            glBindBuffer(0x8893, tile.Indices);
            BufferBytes(0x8893, new IntPtr(indices.Length), indices, 0x88E4);
            tile.Count = indices.Length / sizeof(uint);
            tiles.Add(tile);
        }
        glViewport(0, 0, width, height);
        glEnable(0x0B71);
        glClearColor(0, 0, 0, 0);
        Action<uint, float, string> capture = (program, season, name) =>
        {
            glClear(0x4100);
            glUseProgram(program);
            int position = glGetAttribLocation(program, "position"), normal = glGetAttribLocation(program, "normal");
            glUniform1i(Uniform(program, "lsMask"), 5);
            glUniform1f(Uniform(program, "lsMaskEnabled"), 1);
            glUniform1f(Uniform(program, "lsQuality"), 2);
            glUniform1f(Uniform(program, "lsSeason"), season);
            foreach (CropTile tile in tiles)
            {
                var data = tile.Data;
                glUniform4f(Uniform(program, "lsTile"), data[1], data[2], data[3], data[4]);
                glUniform3f(Uniform(program, "testTileOffset"), data[5], data[6], data[7]);
                glActiveTexture(0x84C0 + 5);
                glBindTexture(0x0DE1, tile.Mask);
                glBindBuffer(0x8892, tile.Vertices);
                glBindBuffer(0x8893, tile.Indices);
                glEnableVertexAttribArray((uint)position);
                glVertexAttribPointer((uint)position, 3, 0x1406, 0, 24, IntPtr.Zero);
                if (normal >= 0)
                {
                    glEnableVertexAttribArray((uint)normal);
                    glVertexAttribPointer((uint)normal, 3, 0x1406, 0, 24, new IntPtr(12));
                }
                glDrawElements(4, tile.Count, 0x1405, IntPtr.Zero);
            }
            SaveFloatPixels(Path.Combine(sources, name + ".bin"), width, height);
        };
        capture(programs[pose + "-mask"], 0, pose + "-mask");
        capture(programs[pose + "-base"], seasons[2], pose + "-2-0");
        for (int day = 0; day < 5; day++)
            if (pose == "aerial" || day == 2) capture(programs[pose + "-crop"], seasons[day], pose + "-" + day + "-1");
        glDisable(0x0B71);
        CheckGl("Crop pose readback");
    }
}
