using System;
using System.IO;
using System.Runtime.InteropServices;

public static partial class SkyAngleSmoke
{
    [DllImport("libGLESv2", EntryPoint="glDisable")] static extern void RiverDisable(uint cap);
    [DllImport("libGLESv2", EntryPoint="glPolygonOffset")] static extern void RiverPolygonOffset(float factor, float units);

    public static void CarmonaViews(string angle, string sources)
    {
        RunWithProfile(angle,sources,false,0,0,false,0,false,false,false,(programs,dir) => {
            const int width = 960, height = 540;
            uint framebuffer,buffer,depth;
            glGenFramebuffers(1,out framebuffer);
            glBindFramebuffer(0x8D40,framebuffer);
            Attach(FloatTexture(7,width,height,false,true));
            glGenRenderbuffers(1,out depth);
            glBindRenderbuffer(0x8D41,depth);
            glRenderbufferStorage(0x8D41,0x81A6,width,height);
            glFramebufferRenderbuffer(0x8D40,0x8D00,0x8D41,depth);
            glEnable(0x0B71);
            glViewport(0,0,width,height);
            glGenBuffers(1,out buffer);
            glBindBuffer(0x8892,buffer);
            glClearColor(.34f,.52f,.69f,1);
            uint opaque=programs["context"], water=programs["kerb"];
            // The production fragment declares both sampler types. Keep their
            // units distinct even when the optical branch is disabled.
            glUseProgram(water);
            glUniform1i(glGetUniformLocation(water,"oCoastPages"),1);
            glUniform1i(glGetUniformLocation(water,"oCoastShore"),2);
            int[] widths={4,3,3,2,4,1};
            foreach(string path in Directory.GetFiles(dir,"*.mesh")) {
                glClear(0x4100);
                byte[] bytes=File.ReadAllBytes(path);
                DetailBufferData(0x8892,new IntPtr(bytes.Length),bytes,0x88E4);
                int offset=16;
                for(uint i=0;i<widths.Length;i++){
                    glEnableVertexAttribArray(i);
                    glVertexAttribPointer(i,widths[i],0x1406,0,68,new IntPtr(offset));
                    offset+=4*widths[i];
                }
                int landCount=BitConverter.ToInt32(bytes,0);
                int waterCount=BitConverter.ToInt32(bytes,4);
                glEnable(0x0B44);
                RiverDisable(0x8037);
                glUseProgram(opaque);
                glDrawArrays(4,0,landCount);
                CheckGl(path+" opaque");
                RiverDisable(0x0B44);
                glEnable(0x8037);
                RiverPolygonOffset(-1,-2);
                glUseProgram(water);
                glDrawArrays(4,landCount,waterCount);
                CheckGl(path+" river");
                SaveFloatPixels(path+".bin",width,height);
            }
        });
    }
}
