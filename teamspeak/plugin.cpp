#include <windows.h>
#include <cstdio>
#include <cstring>
#include <string>
#include "ts3_functions.h"

static TS3Functions api;
static uint64 recording=0;
#define EXPORT extern "C" __declspec(dllexport)
EXPORT const char* ts3plugin_name(){return "Openbox Comms";}
EXPORT const char* ts3plugin_version(){return "1.0.0";}
EXPORT int ts3plugin_apiVersion(){return 26;}
EXPORT const char* ts3plugin_author(){return "Openbox";}
EXPORT const char* ts3plugin_description(){return "Use /openbox start and /openbox stop to record a local WAV with TeamSpeak's recorder. Get everyone's consent first.";}
EXPORT void ts3plugin_setFunctionPointers(const TS3Functions funcs){api=funcs;}
EXPORT int ts3plugin_init(){return 0;}
EXPORT void ts3plugin_shutdown(){if(recording)api.stopRecording(recording);recording=0;}
EXPORT const char* ts3plugin_commandKeyword(){return "openbox";}
EXPORT int ts3plugin_processCommand(uint64 server,const char* command){
 if(!strcmp(command,"stop") && recording){
  if(!api.stopRecording(recording)){
   recording=0;
   api.printMessageToCurrentTab("Openbox recording stopped. Open Voice comms in the viewer.");
  }else api.printMessageToCurrentTab("Could not stop recording. Check TeamSpeak's recording menu.");
 }else if(!strcmp(command,"start") && !recording){
  wchar_t folder[MAX_PATH];
  DWORD n=GetEnvironmentVariableW(L"LOCALAPPDATA",folder,MAX_PATH);
  if(!n||n>MAX_PATH-72)return 1;
  std::wstring dir=std::wstring(folder)+L"\\Openbox";
  CreateDirectoryW(dir.c_str(),nullptr);
  dir+=L"\\Recordings";
  CreateDirectoryW(dir.c_str(),nullptr);
  SYSTEMTIME t;GetLocalTime(&t);
  wchar_t file[64];swprintf(file,64,L"\\%04u-%02u-%02u_%02u-%02u-%02u-%03u.wav",t.wYear,t.wMonth,t.wDay,t.wHour,t.wMinute,t.wSecond,t.wMilliseconds);
  char path[4*MAX_PATH];
  if(!WideCharToMultiByte(CP_UTF8,0,(dir+file).c_str(),-1,path,sizeof(path),nullptr,nullptr))return 1;
  if(!api.startRecording(server,0,1,path)){
   recording=server;
   api.printMessageToCurrentTab("Openbox recording started. Use /openbox stop to finish.");
  }else api.printMessageToCurrentTab("Recording could not start. Check TeamSpeak's recording menu.");
 }else api.printMessageToCurrentTab(recording?"Use /openbox stop":"Get consent from everyone, then use /openbox start");
 return 0;
}
