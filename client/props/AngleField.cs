using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    public static void RunField(string angleDirectory, string sources)
    {
        RunWithProfile(angleDirectory, sources, false, 0, 0, false, 0, false, false, false, ProfileField);
    }

    static void ProfileField(Dictionary<string, uint> programs, string sources)
    {
        const int width = 256, height = 192;
        uint program = programs["field-palette"], framebuffer, color, buffer;
        glGenFramebuffers(1, out framebuffer);
        glBindFramebuffer(0x8D40, framebuffer);
        glGenTextures(1, out color);
        glBindTexture(0x0DE1, color);
        glTexImage2D(0x0DE1, 0, 0x8058, width, height, 0, 0x1908, 0x1401, null);
        glFramebufferTexture2D(0x8D40, 0x8CE0, 0x0DE1, color, 0);
        if (glCheckFramebufferStatus(0x8D40) != 0x8CD5) throw new InvalidOperationException("Field palette framebuffer incomplete");

        byte[] source = File.ReadAllBytes(Path.Combine(sources, "hedge.bin"));
        var vertices = new float[source.Length / sizeof(float)];
        Buffer.BlockCopy(source, 0, vertices, 0, source.Length);
        glGenBuffers(1, out buffer);
        glBindBuffer(0x8892, buffer);
        glBufferData(0x8892, new IntPtr(source.Length), vertices, 0x88E4);
        uint position = (uint)glGetAttribLocation(program, "position");
        glEnableVertexAttribArray(position);
        glVertexAttribPointer(position, 3, 0x1406, 0, 0, IntPtr.Zero);
        glUseProgram(program);
        glViewport(0, 0, width, height);
        glEnable(0x0B44); // CULL_FACE
        glClearColor(0, 0, 0, 0);
        var pixels = new byte[width * height * 4];
        var pin = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        try
        {
            glUniformMatrix4fv(Uniform(program, "modelMatrix"), 1, 0, new float[] {
                1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
            });
            glUniform1f(Uniform(program, "uDistance"), 50f);
            glUniform1f(Uniform(program, "uZoom"), 1f);
            foreach (string row in File.ReadAllLines(Path.Combine(sources, "hedge-season.txt")))
            {
                string[] fields = row.Split(' ');
                float flowering = float.Parse(fields[1], CultureInfo.InvariantCulture);
                glUniform1f(Uniform(program, "uHydrangeaBloom"), flowering);
                foreach (float pitch in new[] { 0f, 0.44f, 0.87f })
                {
                    int area = 0, blue = 0, lilac = 0, white = 0;
                    int crownLow = height, crownHigh = 0, gapColumns = 0, columns = 0;
                    for (int seed = 0; seed < 8; seed++)
                    {
                        glClear(0x4000);
                        glUniform1f(Uniform(program, "uPitch"), pitch);
                        glUniformMatrix4fv(Uniform(program, "instanceMatrix"), 1, 0, new float[] {
                            17, 0, 0, 0, 0, 1.8f, 0, 0, 0, 0, 1.8f, 0, 29 * seed, 0, 19 * seed, 1,
                        });
                        glUniform3f(Uniform(program, "cameraPosition"), 29 * seed,
                            0.8f + 50f * (float)Math.Sin(pitch), 19 * seed - 50f * (float)Math.Cos(pitch));
                        glDrawArrays(4, 0, vertices.Length / 3);
                        glReadPixels(0, 0, width, height, 0x1908, 0x1401, pin.AddrOfPinnedObject());
                        if (pitch == 0f)
                        {
                            // Central 13 m of the 17 m hedge, away from the cuts at its ends.
                            for (int x = 58; x < 198; x++)
                            {
                                int highest = height - 1;
                                while (highest >= 0 && pixels[4 * (width * highest + x) + 3] == 0) highest--;
                                crownHigh = Math.Max(crownHigh, highest);
                                crownLow = Math.Min(crownLow, highest);
                                if (pixels[4 * (width * 88 + x) + 3] == 0) gapColumns++;
                                columns++;
                            }
                        }
                        CountFieldPalette(pixels, ref area, ref blue, ref lilac, ref white);
                    }
                    double blueFraction = (double)blue / area;
                    Console.WriteLine(string.Format(CultureInfo.InvariantCulture,
                        "{0} at {1:F2} rad, 50 m: {2:P1} blue, {3:P1} lilac, {4:P1} white ({5} pixels)",
                        fields[0], pitch, blueFraction, (double)lilac / area, (double)white / area, area));
                    double flowerFraction = (double)(blue + lilac + white) / area;
                    if (area < 1000 || flowering == 1 && (flowerFraction < 0.25 || flowerFraction > 0.45 ||
                        blue <= lilac || blue <= white || lilac == 0 || white == 0) ||
                        flowering == 0 && blue + lilac + white > 0)
                        throw new InvalidOperationException("Unexpected 50 m hydrangea coverage: " + fields[0]);
                    if (pitch == 0f && flowering == 1)
                    {
                        double gaps = (double)gapColumns / columns;
                        Console.WriteLine(string.Format(CultureInfo.InvariantCulture,
                            "July crown relief: {0} px; base gaps: {1:P1} ({2} columns)", crownHigh - crownLow, gaps, columns));
                        if (crownLow < 98 || crownHigh - crownLow < 5 || gaps < 0.02 || gaps > 0.25)
                            throw new InvalidOperationException("Unexpected shrub outline or base coverage");
                    }
                }
            }
            ProfileNearField(program, vertices.Length / 3, width, height, pixels, pin.AddrOfPinnedObject());

            source = File.ReadAllBytes(Path.Combine(sources, "hedge-far.bin"));
            vertices = new float[source.Length / sizeof(float)];
            Buffer.BlockCopy(source, 0, vertices, 0, source.Length);
            glBufferData(0x8892, (IntPtr)source.Length, vertices, 0x88E4);
            glClear(0x4000);
            glUniform1f(Uniform(program, "uDistance"), 600f);
            glUniform1f(Uniform(program, "uTargetX"), 0f);
            glUniform1f(Uniform(program, "uZoom"), 1f);
            glUniform1i(Uniform(program, "uFieldProfile"), 0);
            glUniform1f(Uniform(program, "uPitch"), 0.44f);
            glUniform1f(Uniform(program, "uHydrangeaBloom"), 1f);
            glUniform3f(Uniform(program, "cameraPosition"), 0, 256.36f, -542.85f);
            glUniformMatrix4fv(Uniform(program, "instanceMatrix"), 1, 0, new float[] {
                72, 0, 0, 0, 0, 1.8f, 0, 0, 0, 0, 2.04f, 0, 0, 0, 0, 1,
            });
            glDrawArrays(4, 0, vertices.Length / 3);
            glReadPixels(0, 0, width, height, 0x1908, 0x1401, pin.AddrOfPinnedObject());
            int greenPixels = 0, farPixels = 0;
            for (int i = 0; i < pixels.Length; i += 4)
            {
                if (pixels[i + 3] == 0) continue;
                farPixels++;
                if (pixels[i + 1] > pixels[i + 2] && pixels[i + 1] > pixels[i]) greenPixels++;
            }
            Console.WriteLine(string.Format(CultureInfo.InvariantCulture,
                "July at 600 m: {0}/{1} green pixels", greenPixels, farPixels));
            if (farPixels < 60 || greenPixels < farPixels * 0.90)
                throw new InvalidOperationException("Far hedge lost its green field line");
            CheckGl("Field palette projection");
        }
        finally { pin.Free(); }
    }

    static void ProfileNearField(uint program, int vertices, int width, int height, byte[] pixels, IntPtr target)
    {
        Action<float, float, float, float, int, float, int> draw =
            (distance, x, heightM, bloom, profile, zoom, seed) => {
                glUniformMatrix4fv(Uniform(program, "instanceMatrix"), 1, 0, new float[] {
                    17, 0, 0, 0, 0, heightM, 0, 0, 0, 0, 1.8f, 0, 29 * seed, 0, 19 * seed, 1,
                });
                glUniform1f(Uniform(program, "uDistance"), distance);
                glUniform1f(Uniform(program, "uTargetX"), x);
                glUniform1f(Uniform(program, "uZoom"), zoom);
                glUniform1f(Uniform(program, "uPitch"), 0f);
                glUniform1f(Uniform(program, "uHydrangeaBloom"), bloom);
                glUniform1i(Uniform(program, "uFieldProfile"), profile);
                glUniform3f(Uniform(program, "cameraPosition"), x + 29 * seed, 0.8f, 19 * seed - distance);
                glClear(0x4000);
                glDrawArrays(4, 0, vertices);
                glReadPixels(0, 0, width, height, 0x1908, 0x1401, target);
            };
        draw(8f, 0.875f, 1.8f, 0f, 3, 1f, 0);
        double coreError = FieldEllipseError(pixels, width, height);
        draw(8f, 0.875f, 1.8f, 0f, 2, 1f, 0);
        double crownError = FieldEllipseError(pixels, width, height);
        Console.WriteLine("Crown contour RMS error against fitted ellipse at 8 m: core {0:P2}, leafy {1:P2}",
            coreError, crownError);
        if (crownError < 0.020 || crownError < 1.4 * coreError)
            throw new InvalidOperationException("The dormant crown rim is too smooth");

        draw(8f, 0f, 1.8f, 0f, 1, 1f, 0);
        var winter = (byte[])pixels.Clone();
        draw(8f, 0f, 1.8f, 1f, 1, 1f, 0);
        var relief = new List<double>();
        for (int i = 0; i < pixels.Length; i += 4)
        {
            if (pixels[i + 2] != 255 || winter[i + 3] == 0) continue;
            double rise = ((winter[i] - pixels[i]) * 256 + winter[i + 1] - pixels[i + 1]) / 16383.0;
            relief.Add(rise);
        }
        relief.Sort();
        double median = relief.Count == 0 ? 0 : relief[relief.Count / 2];
        Console.WriteLine("July mophead relief at 8 m: {0:F3} m median ({1} head pixels over winter foliage)", median, relief.Count);
        if (relief.Count < 400 || median < 0.05)
            throw new InvalidOperationException("Flower heads do not stand out from the foliage");

        foreach (float distance in new[] { 8f, 30f })
        {
            int area = 0, blue = 0, lilac = 0, white = 0;
            for (int seed = 0; seed < 8; seed++)
            {
                draw(distance, 0f, 1.8f, 1f, 0, 1f, seed);
                CountFieldPalette(pixels, ref area, ref blue, ref lilac, ref white);
            }
            double flowers = (double)(blue + lilac + white) / area;
            Console.WriteLine("July flowers cover {0:P1} at {1} m and eye height", flowers, distance);
            if (area < 1000 || flowers < 0.25 || flowers > 0.45)
                throw new InvalidOperationException("Close July flower cover falls outside 25–45%");
        }

        draw(59.9f, 0f, 1.8f, 1f, 0, 59.9f / 30f, 0);
        var before = (byte[])pixels.Clone();
        draw(60.1f, 0f, 1.8f, 1f, 0, 60.1f / 30f, 0);
        int changed = 0, coverage = 0;
        for (int i = 0; i < pixels.Length; i += 4)
        {
            if (pixels[i + 3] == 0 && before[i + 3] == 0) continue;
            coverage++;
            if (Math.Abs(pixels[i + 3] - before[i + 3]) > 120 ||
                Math.Abs(pixels[i + 2] - before[i + 2]) > 48) changed++;
        }
        Console.WriteLine("LOD crossing at 60 m: {0:P2} of hedge pixels changed", (double)changed / coverage);
        if (coverage == 0 || changed > coverage * 0.08)
            throw new InvalidOperationException("The crown changes abruptly at 60 m");

        var tops = new List<double>();
        const float windDistance = 32f, windHeight = 2.25f;
        for (int seed = 0; seed < 8; seed++)
        {
            draw(windDistance, 0f, windHeight, 0f, 0, 1f, seed);
            for (int x = 25; x < width - 25; x++)
            {
                int y = height - 1;
                while (y >= 0 && pixels[4 * (width * y + x) + 3] == 0) y--;
                if (y >= 0) tops.Add(0.8 + (y + 0.5 - height / 2) * windDistance * Math.Tan(33.5 * Math.PI / 180) / 360);
            }
        }
        tops.Sort();
        double low = tops[tops.Count / 10], high = tops[tops.Count * 9 / 10];
        Console.WriteLine("Green windbreak at 32 m: p10/p90 crown height {0:F2}/{1:F2} m over {2} columns", low, high, tops.Count);
        if (high - low < 0.18 * windHeight || high > 1.32 * windHeight)
            throw new InvalidOperationException("Green windbreak crown heights are too uniform or exceed the hull");
    }

    static void CountFieldPalette(byte[] pixels, ref int area, ref int blue, ref int lilac, ref int white)
    {
        for (int i = 0; i < pixels.Length; i += 4)
        {
            if (pixels[i + 3] == 0) continue;
            area++;
            int r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
            if (r >= 150 && g >= 150 && b >= 150) white++;
            else if (b > r + 28 && b > g + 28 && g >= r + 10) blue++;
            else if (b > r + 25 && r > g + 5) lilac++;
        }
    }

    static double FieldEllipseError(byte[] image, int width, int height)
    {
        Func<int, int, bool> inside = (x, y) => image[(y * width + x) * 4 + 3] != 0;
        double sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, count = 0;
        for (int y = 1; y < height - 1; y++)
        for (int x = 1; x < width - 1; x++)
        {
            if (!inside(x, y)) continue;
            sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; count++;
        }
        if (count < 500) throw new InvalidOperationException("Crown profile is empty");
        double mx = sx / count, my = sy / count;
        // A filled ellipse has second moments equal to one fourth of its
        // squared semi-axes. Fit that ellipse, then measure its rim residual.
        double xx = 4 * (sxx / count - mx * mx), yy = 4 * (syy / count - my * my);
        double xy = 4 * (sxy / count - mx * my), determinant = xx * yy - xy * xy;
        double error = 0, edge = 0;
        for (int y = 1; y < height - 1; y++)
        for (int x = 1; x < width - 1; x++)
        {
            if (!inside(x, y) || inside(x - 1, y) && inside(x + 1, y) && inside(x, y - 1) && inside(x, y + 1)) continue;
            double a = x - mx, b = y - my;
            double residual = Math.Sqrt((yy * a * a - 2 * xy * a * b + xx * b * b) / determinant) - 1.0;
            error += residual * residual;
            edge++;
        }
        return Math.Sqrt(error / edge);
    }
}
