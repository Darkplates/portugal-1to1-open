using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    const int PoolWidth = 1280, PoolHeight = 720;
    [DllImport("libGLESv2")] static extern void glDeleteTextures(int count, ref uint textures);

    public static void RunPools(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, ProfilePools);
    }

    static void ProfilePools(Dictionary<string, uint> programs, string sources)
    {
        uint framebuffer, depth, buffer;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenTextures(1, out depth);
        glBindTexture(0x0DE1, depth);
        ConfigureTexture(0x0DE1, 0x812F);
        glTexImage2D(0x0DE1, 0, 0x81A6, PoolWidth, PoolHeight, 0, 0x1902, 0x1405, null);
        glFramebufferTexture2D(0x8D40, 0x8D00, 0x0DE1, depth, 0);
        Attach(Texture2D(0, PoolWidth, PoolHeight, null));
        glGenBuffers(1, out buffer);
        glBindBuffer(0x8892, buffer);
        glViewport(0, 0, PoolWidth, PoolHeight);
        glEnable(0x0B71);
        foreach (var path in Directory.GetFiles(sources, "*.geom"))
        {
            string name = Path.GetFileNameWithoutExtension(path);
            uint texture = Texture2D(0, 512, 512, File.ReadAllBytes(Path.Combine(sources, name + ".bitmap")));
            var uniforms = LookUniforms(Path.Combine(sources, name + ".txt"));
            using (var stream = File.OpenRead(path))
            using (var reader = new BinaryReader(stream))
            {
                glClearColor(0.55f, 0.63f, 0.67f, 1);
                glClear(0x4000 | 0x0100);
                DrawPoolMesh(programs["poolGround"], reader, uniforms, texture, 0);
                DrawPoolMesh(programs["poolGround"], reader, uniforms, texture, 1);
                ReadPoolPixels(sources, name + "-ground");
                DrawPoolMesh(programs["poolWater"], reader, uniforms, texture, 0);
                ReadPoolPixels(sources, name + "-composite");
            }
            glDeleteTextures(1, ref texture);
        }
        glDisable(0x0B71);
    }

    static void DrawPoolMesh(uint program, BinaryReader reader, Dictionary<string, float[]> uniforms, uint texture, int wall)
    {
        int vertices = reader.ReadInt32();
        if (vertices == 0) return;
        var bytes = reader.ReadBytes(vertices * 32);
        var data = new float[bytes.Length / 4];
        Buffer.BlockCopy(bytes, 0, data, 0, bytes.Length);
        glBufferData(0x8892, new IntPtr(bytes.Length), data, 0x88E4);
        glUseProgram(program);
        foreach (var uniform in uniforms) SetFloats(program, uniform.Key, uniform.Value);
        glUniform1f(glGetUniformLocation(program, "poolWall"), wall);
        glActiveTexture(0x84C0);
        glBindTexture(0x0DE1, texture);
        glUniform1i(glGetUniformLocation(program, "poolBitmap"), 0);
        glUniform1i(glGetUniformLocation(program, "oCoastPages"), 3);
        glUniform1i(glGetUniformLocation(program, "oCoastShore"), 4);
        PoolAttribute(program, "position", 3, 0);
        PoolAttribute(program, "uv", 2, 12);
        PoolAttribute(program, "aWater", 3, 20);
        glDrawArrays(4, 0, vertices);
        CheckGl("Pool geometry");
    }

    static void PoolAttribute(uint program, string name, int size, int offset)
    {
        int index = glGetAttribLocation(program, name);
        if (index < 0) return;
        glEnableVertexAttribArray((uint)index);
        glVertexAttribPointer((uint)index, size, 0x1406, 0, 32, new IntPtr(offset));
    }

    static void ReadPoolPixels(string directory, string name)
    {
        var data = new byte[PoolWidth * PoolHeight * 4];
        var pinned = GCHandle.Alloc(data, GCHandleType.Pinned);
        try { glReadPixels(0, 0, PoolWidth, PoolHeight, 0x1908, 0x1401, pinned.AddrOfPinnedObject()); }
        finally { pinned.Free(); }
        CheckGl("Pool readback");
        File.WriteAllBytes(Path.Combine(directory, name + ".rgba"), data);
    }
}
