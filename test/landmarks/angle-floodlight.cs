using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    const int WallSize = 16;

    static byte[] DrawFloodlightWall(uint program, float night, float horizontal = 0)
    {
        FullscreenProgram(program);
        glViewport(0, 0, WallSize, WallSize);
        var identity = new float[] { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 };
        SetFloats(program, "viewMatrix", identity);
        SetFloats(program, "modelMatrix", identity);
        SetFloats(program, "uLandmarkNight", new[] { night });
        SetFloats(program, "uLandmarkReach", new[] { 13f });
        SetFloats(program, "uFixtureHorizontal", new[] { horizontal });
        glDrawArrays(4, 0, 3);
        var rgba = new byte[WallSize * WallSize * 4];
        var buffer = GCHandle.Alloc(rgba, GCHandleType.Pinned);
        try { glReadPixels(0, 0, WallSize, WallSize, 0x1908, 0x1401, buffer.AddrOfPinnedObject()); }
        finally { buffer.Free(); }
        CheckGl("Floodlight wall");
        return rgba;
    }

    static double WallLuma(byte[] image, int x, int y)
    {
        int i = (y * WallSize + x) * 4;
        return 0.2126 * image[i] + 0.7152 * image[i + 1] + 0.0722 * image[i + 2];
    }

    static void CheckFloodlightWall(Dictionary<string, uint> programs, string sources)
    {
        uint framebuffer, triangle;
        var target = Texture2D(0, WallSize, WallSize, null);
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        Attach(target);
        glGenBuffers(1, out triangle);
        glBindBuffer(0x8892, triangle);
        glBufferData(0x8892, new IntPtr(60), new float[] { -1,-1,0,0,0, 3,-1,0,2,0, -1,3,0,0,2 }, 0x88E4);
        var baseline = DrawFloodlightWall(programs["baseline-wall"], 0);
        var candidate = DrawFloodlightWall(programs["candidate-wall"], 0);
        if (!baseline.SequenceEqual(candidate))
            throw new InvalidOperationException("Noon wall RGBA differs from baseline.");
        if (WallLuma(candidate, 0, 0) <= 0 || WallLuma(candidate, 0, 0) == WallLuma(candidate, 1, 0))
            throw new InvalidOperationException("Noon wall did not render patterned albedo: " + string.Join(",", candidate.Take(12)));

        var night = DrawFloodlightWall(programs["candidate-wall"], 1);
        var roof = DrawFloodlightWall(programs["candidate-wall"], 1, 1);
        var before = DrawFloodlightWall(programs["baseline-wall"], 1);
        Func<int, int, double> light = (x, y) => WallLuma(night, x, y) - WallLuma(candidate, x, y);
        double peak = light(0, 0), gap = light(4, 0), next = light(8, 0), top = light(0, 13);
        double horizontal = WallLuma(roof, 0, 0) - WallLuma(candidate, 0, 0);
        Console.WriteLine("Noon RGBA bytes equal: {0}", candidate.Length);
        Console.WriteLine("Night added luma (8-bit, peak/gap/next/top): baseline {0:F2}/{1:F2}/{2:F2}/{3:F2}; candidate {4:F2}/{5:F2}/{6:F2}/{7:F2}",
            WallLuma(before, 0, 0) - WallLuma(baseline, 0, 0), WallLuma(before, 4, 0) - WallLuma(baseline, 4, 0),
            WallLuma(before, 8, 0) - WallLuma(baseline, 8, 0), WallLuma(before, 0, 13) - WallLuma(baseline, 0, 13),
            peak, gap, next, top);
        Console.WriteLine("Night horizontal added luma (8-bit): {0:F2}", horizontal);
        if (peak <= 0 || gap <= 0 || gap / peak >= 0.25 || Math.Abs(peak - next) / peak > 0.08 ||
            top / peak >= 0.25 || horizontal / peak > 0.12)
            throw new InvalidOperationException("Night wall diverged from the pooled falloff.");
    }

    public static void CheckLandmarkFloodlight(string angle, string sources)
    {
        RunWithProfile(angle, sources, false, 0, 0, false, 0, false, false, false, CheckFloodlightWall);
    }
}
