export type MediaKind = 'audio' | 'video'
export type Signal = {
  callId: string
  description?: RTCSessionDescriptionInit
  candidate?: RTCIceCandidateInit
}

// One offerer per connection. Reserve both media slots so switching devices on
// and off during a round never requires another SDP negotiation.
export class FocusPeer {
  private pc: RTCPeerConnection
  private slots = new Map<MediaKind, RTCRtpTransceiver>()
  private pending: RTCIceCandidateInit[] = []
  private sequence = Promise.resolve()
  private closed = false

  constructor(
    readonly id: string,
    servers: RTCIceServer[],
    host: boolean,
    private local: () => MediaStream | null,
    private send: (signal: Signal) => void,
    remote: (stream: MediaStream) => void,
    private failed: () => void,
  ) {
    this.pc = new RTCPeerConnection({ iceServers: servers })
    const stream = new MediaStream()
    this.pc.ontrack = ({ track }) => {
      stream.addTrack(track)
      remote(stream)
    }
    this.pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.send({ callId: id, candidate: candidate.toJSON() })
    }
    this.pc.onconnectionstatechange = () => {
      if (this.pc.connectionState === 'failed') this.failed()
    }
    if (host) {
      for (const kind of ['audio', 'video'] as const) {
        this.slots.set(kind, this.pc.addTransceiver(kind, { direction: 'sendrecv' }))
      }
      this.enqueue(async () => {
        await this.syncTracks()
        await this.describe(await this.pc.createOffer())
      })
    }
  }

  private enqueue(operation: () => Promise<void>) {
    this.sequence = this.sequence.then(async () => {
      if (!this.closed) await operation()
    }).catch(() => { if (!this.closed) this.failed() })
  }

  private async describe(description: RTCSessionDescriptionInit) {
    await this.pc.setLocalDescription(description)
    if (!this.closed) this.send({ callId: this.id, description })
  }

  syncTracks() {
    return Promise.all(Array.from(this.slots, ([kind, slot]) => {
      const track = this.local()?.getTracks().find(item => item.kind === kind)
      return slot.sender.replaceTrack(track ?? null)
    }))
  }

  receive(signal: Signal) {
    this.enqueue(async () => {
      if (signal.description) {
        await this.pc.setRemoteDescription(signal.description)
        if (signal.description.type === 'offer') {
          for (const slot of this.pc.getTransceivers()) {
            slot.direction = 'sendrecv'
            this.slots.set(slot.receiver.track.kind as MediaKind, slot)
          }
          await this.syncTracks()
          await this.describe(await this.pc.createAnswer())
        }
        for (const candidate of this.pending.splice(0)) await this.pc.addIceCandidate(candidate)
      } else if (signal.candidate) {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(signal.candidate)
        else this.pending.push(signal.candidate)
      }
    })
  }

  close() {
    this.closed = true
    this.pc.onicecandidate = null
    this.pc.ontrack = null
    this.pc.onconnectionstatechange = null
    this.pc.close()
  }
}
