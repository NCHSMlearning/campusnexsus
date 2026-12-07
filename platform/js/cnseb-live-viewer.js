/* Campus Nexus shared WebRTC proctor viewer.
 * The student exam client remains the media publisher; this utility only
 * subscribes to its existing signalling channel and never stores video.
 */
(() => {
  "use strict";
  let active = null;
  const esc = value => String(value ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  function close() {
    if (!active) return;
    const old = active;
    active = null;
    old.timers.forEach(clearTimeout);
    try { old.channel?.send({type:"broadcast",event:"viewer-stop",payload:{studentId:old.studentId,examId:String(old.examId),viewerId:old.viewerId}}); } catch (_) {}
    try { old.peer?.close(); } catch (_) {}
    try { old.client.removeChannel(old.channel); } catch (_) {}
    try { old.video?.pause(); old.video.srcObject = null; } catch (_) {}
    old.modal?.remove();
  }
  async function open({client,studentId,examId,studentName="Student",examName="Examination"}) {
    if (!client?.channel || !studentId || !examId) throw new Error("A valid authenticated client, student and examination are required.");
    close();
    const state = active = {
      client, studentId:String(studentId), examId:Number(examId),
      viewerId:"campusnexus-"+Date.now()+"-"+Math.random().toString(36).slice(2,9),
      channel:null, peer:null, timers:[], queuedIce:[], attempts:0, subscribed:false,
      modal:null, video:null, closed:false
    };
    const modal = document.createElement("div");
    modal.style.cssText="position:fixed;inset:0;z-index:2147483000;background:rgba(2,12,27,.88);display:flex;align-items:center;justify-content:center;padding:16px";
    modal.innerHTML='<section style="width:min(980px,100%);max-height:94vh;overflow:auto;background:#fff;border-radius:16px;color:#10243a;box-shadow:0 24px 80px #0008"><header style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px;background:#0b2942;color:#fff"><div><b>Live examination camera</b><div style="font-size:12px;color:#cbd5e1;margin-top:4px">'+esc(studentName)+' · '+esc(examName)+'</div></div><button type="button" data-close style="border:0;background:transparent;color:#fff;font-size:26px;cursor:pointer" aria-label="Close">&times;</button></header><div style="padding:16px"><div data-status role="status" style="font-size:12px;color:#64748b;margin-bottom:10px">Connecting to student camera…</div><video autoplay muted playsinline style="width:100%;max-height:68vh;min-height:240px;object-fit:contain;background:#050b14;border-radius:12px"></video><p style="font-size:11px;color:#64748b;margin:10px 0 0">Live video is streamed directly from the active examination session. It is not a stored recording.</p></div></section>';
    document.body.appendChild(modal); state.modal=modal; state.video=modal.querySelector("video");
    const status=modal.querySelector("[data-status]");
    const setStatus=t=>{if(active===state&&status)status.textContent=t;};
    modal.querySelector("[data-close]").addEventListener("click",close);
    modal.addEventListener("click",e=>{if(e.target===modal)close();});
    const channelName="nchsm-proctor-live:"+state.examId+":"+state.studentId;
    state.channel=client.channel(channelName,{config:{broadcast:{self:false,ack:false}}});
    state.channel
      .on("broadcast",{event:"offer"},async ({payload})=>{
        if(active!==state||!payload||String(payload.studentId)!==state.studentId||String(payload.examId)!==String(state.examId)||payload.viewerId!==state.viewerId||!payload.offer)return;
        if(state.peer&&state.peer.remoteDescription)return;
        const pc=state.peer=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});
        pc.ontrack=async event=>{
          if(active!==state)return;
          let stream=event.streams?.[0];
          if(!stream){stream=state.video.srcObject instanceof MediaStream?state.video.srcObject:new MediaStream();if(!stream.getTracks().some(t=>t.id===event.track.id))stream.addTrack(event.track);}
          state.video.srcObject=stream;
          try{await state.video.play();setStatus("LIVE · receiving student camera");}catch(_){setStatus("Camera connected. Select the video to start playback.");}
        };
        pc.onicecandidate=event=>{if(!event.candidate||active!==state)return;state.channel.send({type:"broadcast",event:"ice-candidate",payload:{studentId:state.studentId,examId:String(state.examId),viewerId:state.viewerId,candidate:event.candidate.toJSON()}}).catch(()=>{});};
        pc.onconnectionstatechange=()=>{if(active!==state)return;setStatus(pc.connectionState==="connected"?"LIVE · receiving student camera":pc.connectionState==="failed"?"Peer connection failed · checking network path":pc.connectionState==="disconnected"?"Connection interrupted · retrying":"Connecting · "+pc.connectionState);};
        pc.oniceconnectionstatechange=()=>{if(active!==state)return;const ice=pc.iceConnectionState;if(ice==="connected"||ice==="completed")setStatus("LIVE · secure video connected");else if(ice==="checking")setStatus("Connecting · establishing secure video path");else if(ice==="failed")setStatus("Video network path failed · retrying connection");};
        try{
          await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
          for(const candidate of state.queuedIce.splice(0)){try{await pc.addIceCandidate(candidate);}catch(_){}}
          const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
          if(active!==state)return;
          await state.channel.send({type:"broadcast",event:"answer",payload:{studentId:state.studentId,examId:String(state.examId),viewerId:state.viewerId,answer:pc.localDescription}});
        }catch(error){setStatus("Could not establish live video: "+(error.message||"connection error"));}
      })
      .on("broadcast",{event:"ice-candidate"},async ({payload})=>{
        if(active!==state||payload?.viewerId!==state.viewerId||!payload.candidate)return;
        try{const candidate=new RTCIceCandidate(payload.candidate);if(!state.peer?.remoteDescription)state.queuedIce.push(candidate);else await state.peer.addIceCandidate(candidate);}catch(_){}
      })
      .subscribe(channelStatus=>{
        if(active!==state)return;
        if(channelStatus!=="SUBSCRIBED"){state.subscribed=false;if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(channelStatus))setStatus("Secure signalling disconnected · reconnecting");return;}
        state.subscribed=true;setStatus("Connected to signalling · requesting student camera…");
        const request=async()=>{
          if(active!==state||!state.subscribed||state.attempts>=30||state.peer?.connectionState==="connected")return;
          state.attempts++;
          try{await state.channel.send({type:"broadcast",event:"viewer-request",payload:{studentId:state.studentId,examId:String(state.examId),viewerId:state.viewerId,requestedAt:new Date().toISOString()}});}catch(_){}
          if(state.attempts<30)state.timers.push(setTimeout(request,3000));
        };
        request();
        state.timers.push(setTimeout(()=>{if(active===state&&!state.video.srcObject)setStatus("Still waiting for the exam device. Confirm the student is in the active exam with camera enabled; retrying automatically…");},16000));
        state.timers.push(setTimeout(()=>{if(active===state&&!state.video.srcObject&&state.attempts>=30)setStatus("No video response after 90 seconds. The student signalling channel may be offline, or the network may require a TURN relay.");},92000));
      });
  }

  // Inline multi-student monitor: each card owns an independent WebRTC peer
  // and signalling channel. Unlike the modal viewer, this supports many
  // student streams at once without replacing another card's connection.
  const inlineViewers = new WeakMap();
  function stopInline(video) { const state=video&&inlineViewers.get(video); if(state){state.stop();inlineViewers.delete(video);} }
  function attachInline({client,video,studentId,examId,statusElement}) {
    if (!video || !client?.channel || !studentId || !examId) return null;
    const previous=inlineViewers.get(video);
    if(previous) previous.stop();
    const state={client,video,studentId:String(studentId),examId:String(examId),viewerId:"cn-inline-"+Date.now()+"-"+Math.random().toString(36).slice(2,10),channel:null,peer:null,timer:null,attempts:0,queuedIce:[],stopped:false};
    inlineViewers.set(video,state);
    const status=t=>{if(!state.stopped&&statusElement)statusElement.textContent=t;};
    const stop=()=>{if(state.stopped)return;state.stopped=true;if(state.timer)clearTimeout(state.timer);try{state.channel?.send({type:"broadcast",event:"viewer-stop",payload:{studentId:state.studentId,examId:state.examId,viewerId:state.viewerId}});}catch(_){}try{state.peer?.close();}catch(_){}try{state.client.removeChannel(state.channel);}catch(_){}try{video.pause();video.srcObject=null;}catch(_){}};
    state.stop=stop;
    const name="nchsm-proctor-live:"+state.examId+":"+state.studentId;
    state.channel=client.channel(name,{config:{broadcast:{self:false,ack:false}}});
    state.channel
      .on("broadcast",{event:"offer"},async({payload})=>{
        if(state.stopped||!payload||String(payload.studentId)!==state.studentId||String(payload.examId)!==state.examId||payload.viewerId!==state.viewerId||!payload.offer)return;
        if(state.peer&&state.peer.remoteDescription)return;
        const pc=state.peer=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});
        pc.ontrack=async event=>{if(state.stopped)return;let stream=event.streams?.[0];if(!stream){stream=video.srcObject instanceof MediaStream?video.srcObject:new MediaStream();if(!stream.getTracks().some(t=>t.id===event.track.id))stream.addTrack(event.track);}video.srcObject=stream;const placeholder=video.parentElement?.querySelector(".nchsm-card-camera-placeholder,.cn-lecturer-camera-placeholder");if(placeholder)placeholder.style.display="none";video.style.display="block";try{await video.play();status("LIVE · camera connected");}catch(_){status("Camera connected · playback blocked by browser");}};
        pc.onicecandidate=event=>{if(!event.candidate||state.stopped)return;state.channel.send({type:"broadcast",event:"ice-candidate",payload:{studentId:state.studentId,examId:state.examId,viewerId:state.viewerId,candidate:event.candidate.toJSON()}}).catch(()=>{});};
        pc.onconnectionstatechange=()=>{if(!state.stopped&&pc.connectionState!=="connected")status(pc.connectionState==="failed"?"Video connection failed · check network/TURN":"Connecting · "+pc.connectionState);};
        try{await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));for(const candidate of state.queuedIce.splice(0)){try{await pc.addIceCandidate(candidate);}catch(_){}}const answer=await pc.createAnswer();await pc.setLocalDescription(answer);if(!state.stopped)await state.channel.send({type:"broadcast",event:"answer",payload:{studentId:state.studentId,examId:state.examId,viewerId:state.viewerId,answer:pc.localDescription}});}catch(error){status("Video error · "+(error.message||"connection failed"));}
      })
      .on("broadcast",{event:"ice-candidate"},async({payload})=>{if(state.stopped||payload?.viewerId!==state.viewerId||!payload.candidate)return;try{const candidate=new RTCIceCandidate(payload.candidate);if(!state.peer?.remoteDescription)state.queuedIce.push(candidate);else await state.peer.addIceCandidate(candidate);}catch(_){};})
      .subscribe(channelStatus=>{
        if(state.stopped)return;
        if(channelStatus!=="SUBSCRIBED"){if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(channelStatus))status("Signalling unavailable · reconnecting");return;}
        status("Connecting to student camera…");
        const request=async()=>{if(state.stopped||state.attempts>=30||state.peer?.connectionState==="connected")return;state.attempts++;try{await state.channel.send({type:"broadcast",event:"viewer-request",payload:{studentId:state.studentId,examId:state.examId,viewerId:state.viewerId,requestedAt:new Date().toISOString()}});}catch(_){}if(state.attempts<30)state.timer=setTimeout(request,3000);};
        request();
      });
    return {stop};
  }

  window.CNSEBLiveViewer={open,close,attachInline,stopInline};
})();