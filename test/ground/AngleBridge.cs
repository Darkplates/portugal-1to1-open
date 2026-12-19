using System;
using System.IO;

public static partial class SkyAngleSmoke
{
    // One static view, with depth and the default CCW front face. Inputs are
    // expanded from the adapter's indexed arrays for the three test programs.
    public static void BridgeViews(string angle, string sources)
    {
        RunWithProfile(angle,sources,false,0,0,false,0,false,false,false,(programs,dir) => {
            uint framebuffer,buffer,depth;
            glGenFramebuffers(1,out framebuffer);
            glBindFramebuffer(0x8D40,framebuffer);
            Attach(FloatTexture(7,960,540,false,true));
            glGenRenderbuffers(1,out depth);
            glBindRenderbuffer(0x8D41,depth);
            glRenderbufferStorage(0x8D41,0x81A6,960,540);
            glFramebufferRenderbuffer(0x8D40,0x8D00,0x8D41,depth);
            glEnable(0x0B71);
            glEnable(0x0B44);
            glViewport(0,0,960,540);
            glGenBuffers(1,out buffer);
            glBindBuffer(0x8892,buffer);
            glClearColor(0,0,0,0);
            string[] names={"context","kerb","rail","asphalt"};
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
                int at=0;
                for(int i=0;i<names.Length;i++){
                    int count=BitConverter.ToInt32(bytes,i*4);
                    if(count==0)continue;
                    uint p=programs[names[i]];
                    glUseProgram(p);
                    float[] identity={1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1};
                    glUniformMatrix4fv(glGetUniformLocation(p,"modelMatrix"),1,0,identity);
                    glUniformMatrix4fv(glGetUniformLocation(p,"viewMatrix"),1,0,identity);
                    glDrawArrays(4,at,count);
                    at+=count;
                }
                CheckGl(path);
                SaveFloatPixels(path+".bin",960,540);
            }
        });
    }
}
