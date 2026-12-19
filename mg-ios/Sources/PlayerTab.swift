import SwiftUI

/// Onglet « Lecture » : ce que la tablette joue, commandes de lecture, volume.
struct PlayerTab: View {
    @ObservedObject var client: SyncClient
    @State private var dragging = false
    @State private var dragValue = 0.0

    private var isTV: Bool { client.tablet.tv == true }

    var body: some View {
        ZStack {
            Backdrop()
            ScrollView {
                VStack(spacing: 16) {
                    PageTitle("Lecture") { EmptyView() }
                    StatusStrip(client: client)
                    nowPlaying
                    controls
                    VolumeCard(client: client)
                    if !client.feedback.isEmpty {
                        Label(client.feedback, systemImage: "exclamationmark.circle.fill")
                            .font(.callout).foregroundColor(Theme.orange)
                    }
                }
                .padding(.horizontal, 20).padding(.top, 12).padding(.bottom, 24)
            }
        }
    }

    // MARK: Titre en cours
    private var subtitle: String {
        if !client.player.known { return "En attente de la tablette…" }
        if client.tablet.media.isEmpty && !client.player.playing { return "Choisissez un contenu dans la Bibliothèque" }
        if isTV { return "Chaîne TV · en direct" }
        return client.player.playing ? "En lecture" : "En pause"
    }

    private var artSymbol: String {
        if isTV { return "tv.fill" }
        return client.player.playing ? "waveform" : "play.rectangle.fill"
    }

    private var nowPlaying: some View {
        VStack(spacing: 18) {
            ZStack {
                RoundedRectangle(cornerRadius: 30, style: .continuous)
                    .fill(LinearGradient(colors: [Theme.accent.opacity(0.85), Theme.violet.opacity(0.75), Theme.blue.opacity(0.7)], startPoint: .topLeading, endPoint: .bottomTrailing))
                Image(systemName: artSymbol)
                    .font(.system(size: 64, weight: .semibold)).foregroundColor(Color.white.opacity(0.92))
                if isTV {
                    VStack {
                        HStack {
                            Chip(symbol: "dot.radiowaves.left.and.right", text: "DIRECT", color: .white)
                            Spacer()
                        }
                        Spacer()
                    }
                    .padding(14)
                }
            }
            .frame(height: 190)
            .shadow(color: Theme.accent.opacity(0.25), radius: 22, y: 10)

            VStack(spacing: 4) {
                Text(client.tablet.media.isEmpty ? "Rien en lecture" : client.tablet.media)
                    .font(.system(size: 22, weight: .bold, design: .rounded))
                    .multilineTextAlignment(.center).lineLimit(2)
                Text(subtitle).font(.subheadline).foregroundColor(.secondary)
            }
            .frame(maxWidth: .infinity)

            if !isTV { scrubber }
        }
        .padding(16).glass(32)
    }

    private var scrubber: some View {
        let dur = Double(client.player.durationMs ?? 0)
        let pos = dragging ? dragValue : Double(client.player.positionMs)
        return VStack(spacing: 4) {
            Slider(
                value: Binding(get: { pos }, set: { dragValue = $0 }),
                in: 0...max(dur, 1),
                onEditingChanged: { editing in
                    if editing { dragging = true; dragValue = Double(client.player.positionMs) }
                    else { client.seek(ms: Int(dragValue)); dragging = false }
                }
            )
            .tint(Theme.accent)
            .disabled(dur <= 0)
            .padding(.vertical, 8)
            .contentShape(Rectangle())
            HStack {
                Text(formatClock(Int(pos))); Spacer()
                Text(dur > 0 ? formatClock(Int(dur)) : "--:--")
            }
            .font(.caption.monospacedDigit()).foregroundColor(.secondary)
        }
    }

    // MARK: Commandes
    private var controls: some View {
        VStack(spacing: 16) {
            HStack(spacing: 18) {
                if isTV {
                    roundButton("chevron.down", 56, label: "Chaîne −") { client.previous() }
                } else {
                    roundButton("backward.end.fill", 50, label: "Précédent") { client.previous() }
                    roundButton("gobackward.10", 56, label: "−10 s") { client.skip(seconds: -10) }
                }
                Button {
                    Haptic.firm()
                    client.togglePlay()
                } label: {
                    Image(systemName: client.player.playing ? "pause.fill" : "play.fill")
                        .font(.system(size: 34, weight: .bold)).foregroundColor(.white)
                        .frame(width: 84, height: 84)
                        .background(Circle().fill(LinearGradient(colors: [Theme.accent, Theme.accent.opacity(0.7)], startPoint: .topLeading, endPoint: .bottomTrailing)))
                        .shadow(color: Theme.accent.opacity(0.5), radius: 16, y: 6)
                }
                .buttonStyle(PressStyle())
                if isTV {
                    roundButton("chevron.up", 56, label: "Chaîne +") { client.next() }
                } else {
                    roundButton("goforward.10", 56, label: "+10 s") { client.skip(seconds: 10) }
                    roundButton("forward.end.fill", 50, label: "Suivant") { client.next() }
                }
            }
            HStack(spacing: 12) {
                BigButton(title: client.tablet.fullscreen == true ? "Quitter le plein écran" : "Plein écran", symbol: "arrow.up.left.and.arrow.down.right", tint: Theme.blue, filled: false) { client.fullscreen() }
                BigButton(title: "Arrêter", symbol: "stop.fill", tint: Theme.accent, filled: false) { client.stopPlayback() }
            }
        }
        .padding(16).glass()
    }

    private func roundButton(_ symbol: String, _ size: CGFloat, label: String, action: @escaping () -> Void) -> some View {
        Button {
            Haptic.tap()
            action()
        } label: {
            VStack(spacing: 4) {
                Image(systemName: symbol)
                    .font(.system(size: size * 0.38, weight: .semibold)).foregroundColor(.white)
                    .frame(width: size, height: size)
                    .background(Circle().fill(Color.white.opacity(0.12)))
                Text(label).font(.system(size: 10, weight: .medium)).foregroundColor(.secondary)
            }
        }
        .buttonStyle(PressStyle())
    }
}

/// Volume système de la tablette : curseur, muet, pas de 10.
struct VolumeCard: View {
    @ObservedObject var client: SyncClient
    @State private var dragging = false
    @State private var value = 0.0
    @State private var lastSend = Date.distantPast
    @State private var mutedFrom: Int? = nil

    var body: some View {
        let cur = client.tablet.volume ?? 0
        let shown = dragging ? value : Double(cur)
        return VStack(spacing: 14) {
            HStack {
                Label("Volume", systemImage: "speaker.wave.2.fill").font(.headline)
                Spacer()
                Text(client.tablet.volume == nil ? "--" : "\(Int(shown)) %")
                    .font(.system(size: 17, weight: .semibold, design: .rounded).monospacedDigit()).foregroundColor(.secondary)
            }
            HStack(spacing: 12) {
                Button {
                    Haptic.tap()
                    toggleMute(cur)
                } label: {
                    Image(systemName: cur == 0 ? "speaker.slash.fill" : "speaker.fill")
                        .foregroundColor(.white).frame(width: 44, height: 44)
                        .background(Circle().fill(Color.white.opacity(0.12)))
                }
                .buttonStyle(PressStyle())
                Slider(
                    value: Binding(get: { shown }, set: { v in
                        value = v
                        if Date().timeIntervalSince(lastSend) > 0.15 { lastSend = Date(); client.setVolume(Int(v)) }
                    }),
                    in: 0...100,
                    onEditingChanged: { editing in
                        if editing { dragging = true; value = Double(cur) }
                        else { client.setVolume(Int(value)); dragging = false; mutedFrom = nil }
                    }
                )
                .tint(Theme.accent)
                Image(systemName: "speaker.wave.3.fill").foregroundColor(.secondary)
            }
            HStack(spacing: 10) {
                step("−10") { client.setVolume(cur - 10) }
                step("+10") { client.setVolume(cur + 10) }
                Spacer()
            }
        }
        .padding(16).glass()
    }

    private func step(_ t: String, action: @escaping () -> Void) -> some View {
        Button {
            Haptic.tap()
            action()
        } label: {
            Text(t).font(.system(size: 16, weight: .bold, design: .rounded)).foregroundColor(.white)
                .frame(width: 72, height: 38)
                .background(Capsule().fill(Color.white.opacity(0.12)))
        }
        .buttonStyle(PressStyle())
    }

    private func toggleMute(_ cur: Int) {
        if cur > 0 { mutedFrom = cur; client.setVolume(0) }
        else { client.setVolume(mutedFrom ?? 40); mutedFrom = nil }
    }
}
