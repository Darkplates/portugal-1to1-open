using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2", EntryPoint = "glBufferData")]
    static extern void UploadIndices(uint target, IntPtr size, ushort[] data, uint usage);
    [DllImport("libGLESv2", EntryPoint = "glDrawElementsInstanced")]
    static extern void DrawInversion(uint mode, int count, uint type, IntPtr offset, int instances);
    [DllImport("libGLESv2", EntryPoint = "glBlendFuncSeparate")]
    static extern void InversionBlend(uint src, uint dst, uint srcAlpha, uint dstAlpha);

    [DllImport("libGLESv2")] static extern void glClearDepthf(float depth);
    [DllImport("libGLESv2")] static extern void glDepthMask(byte enabled);

    // Same indexed plane as Three.js. Time the entire footprint without terrain occlusion.
    static partial void BenchmarkInversion(uint program)
    {
        const int cols = 160, rows = 96;
        var points = new float[(cols+1)*(rows+1)*5];
        var indices = new ushort[cols*rows*6];
        int k = 0;
        for (int j = 0; j <= rows; j++)
        for (int i = 0; i <= cols; i++)
        {
            int v = j*(cols+1)+i;
            points[v*5] = 2f*i/cols-1;
            points[v*5+1] = 1-2f*j/rows;
            if (j == rows || i == cols) continue;
            foreach (int d in new[] {0,cols+1,1,cols+1,cols+2,1}) indices[k++] = (ushort)(v+d);
        }
        uint elements;
        glGenBuffers(1,out elements);
        glBindBuffer(0x8893,elements);
        UploadIndices(0x8893,new IntPtr(k*2),indices,0x88E4);
        glBufferData(0x8892,new IntPtr(points.Length*4),points,0x88E4);
        FullscreenProgram(program);
        glUniform1i(glGetUniformLocation(program,"skyWeatherMap"),3);
        SetFloats(program,"uSunDir",new float[] {0.91f,0.4f,-0.1f});
        SetFloats(program,"uFogColor",new float[] {0.5f,0.64f,0.8f});
        SetFloats(program,"projectionMatrix",new float[] {0.85f,0,0,0, 0,1.51f,0,0, 0,0,-1,-1, 0,0,-0.2f,0});
        Action draw = () => DrawInversion(4,k,0x1403,IntPtr.Zero,4);
        uint depth;
        glActiveTexture(0x84C0);
        glGenTextures(1,out depth);
        glBindTexture(0x0DE1,depth);
        glTexImage2D(0x0DE1,0,0x81A6,1280,720,0,0x1902,0x1405,null);
        glFramebufferTexture2D(0x8D40,0x8D00,0x0DE1,depth,0);
        glEnable(0x0B71);
        glEnable(0x0BE2);
        InversionBlend(0x0302,0x0303,1,0x0303);
        foreach (string label in new[] {"North 08","South 08","South 11","South 16","Front","Pico base"})
        {
            bool pico = label == "Pico base", front = label == "Front", afternoon = label == "South 16";
            float cover = front ? 1.04f : afternoon ? 0.246f : label == "South 11" ? 0.839f : 0.886f;
            float lee = front ? 0.08f : afternoon ? 0.35f : label == "South 11" ? 0.183f : 0.17f;
            SetFloats(program,"bankShape",pico ? new float[] {13000,10000,0.683f,0} :
                new float[] {39000,25000,cover,lee});
            SetFloats(program,"bankLight",new float[] {afternoon ? 0.741f : 1,pico ? 1 : 0,front ? 1 : 0,pico ? 1 : 0});
            float xEye = pico ? -7964 : 5810, zEye = pico ? 5423 : 123;
            float h = pico ? 600 : 3160, mean = pico ? 979 : 1389;
            SetFloats(program,"cameraPosition",new float[] {xEye,h,zEye});
            SetFloats(program,"modelMatrix",new float[] {1,0,0,0, 0,1,0,0, 0,0,1,0, 0,mean,0,1});
            double yaw = pico ? -0.973 : label == "North 08" ? 0 : Math.PI;
            double pitch = pico ? 0.18 : 0.02;
            float c = (float)Math.Cos(pitch), s = (float)Math.Sin(pitch);
            float a = (float)Math.Cos(yaw), b = (float)Math.Sin(yaw);
            float forward = xEye*b+zEye*a;
            SetFloats(program,"modelViewMatrix",new float[] {
                a,b*s,b*c,0, 0,c,-s,0, -b,a*s,a*c,0,
                -xEye*a+zEye*b,(mean-h)*c-forward*s,(h-mean)*s-forward*c,1 });
            glClearColor(0,0,0,0);
            glClear(0x4000 | 0x0100);
            glDepthMask(0);
            glViewport(0,0,1280,720);
            draw();
            int dense = 0, gaps = 0, green = 0, low = 255, high = 0, probeX = 0, probeY = 0;
            var pixel = new byte[4];
            for (int y = 10; y < 350; y += 20)
            for (int x = 20; x < 1280; x += 40)
            {
                int row = pico ? 719-y : y;
                Pixel(x,row,pixel);
                if (pixel[3] > 200) {
                    dense++; probeX = x; probeY = row;
                    green += pixel[1];
                    low = Math.Min(low,(int)pixel[1]);
                    high = Math.Max(high,(int)pixel[1]);
                }
                if (pixel[3] < 30) gaps++;
            }
            Console.WriteLine("{0}: {1} dense, {2} gaps in 544 samples",label,dense,gaps);
            if (dense > 0) Console.WriteLine("Dense green channel: {0} to {1}, mean {2}",low,high,green/dense);
            if (afternoon ? gaps < 300 : pico ? high-low < 24 || gaps < 10 :
                dense < 240 || (front && green/dense > 100))
                throw new InvalidOperationException(label+" failed inversion coverage or lighting");
            TimeHorizonDraws(label,1280,720,null,draw);
            if (front) {
                // Sweep a fixed ray through the four slices. Partial coverage
                // must retain the underlying slope's colour at the contact.
                var levels = new HashSet<byte>();
                glClearColor(1,0,0,0);
                for (int d = 2900; d <= 4600; d += 10) {
                    glDepthMask(1);
                    glClearDepthf((float)(Math.Log(d+1,2)*0.041));
                    glClear(0x4000 | 0x0100);
                    glDepthMask(0);
                    draw();
                    Pixel(640,100,pixel);
                    if (pixel[3] == 0 && pixel[0] != 255)
                        throw new InvalidOperationException("Lost ridge colour");
                    if (pixel[3] > 0 && pixel[3] < 210 && pixel[0] > pixel[1]) levels.Add(pixel[3]);
                }
                Console.WriteLine("Front contact: {0} partial coverage levels",levels.Count);
                if (levels.Count < 2) throw new InvalidOperationException("Hard inversion contact");
                glClearColor(0,0,0,0);
            }
            // A ridge 100 m ahead is above the maximum top even at the bottom of the view.
            glDepthMask(1);
            glClearDepthf((float)(Math.Log(101,2)*0.041));
            glClear(0x4000 | 0x0100);
            draw();
            Pixel(probeX,probeY,pixel);
            if (pixel[3] != 0) throw new InvalidOperationException(label+" covered the foreground ridge");
            glClearDepthf(1);
        }
        glDisable(0x0BE2);
        glDisable(0x0B71);
        glFramebufferTexture2D(0x8D40,0x8D00,0x0DE1,0,0);
    }
}
