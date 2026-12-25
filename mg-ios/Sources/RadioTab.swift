import SwiftUI

/// Onglet « Radio » : choisit une station sur la tablette, précédente / arrêt / suivante.
struct RadioTab: View {
    @ObservedObject var client: SyncClient
    @State private var query = ""

    private let stations = [
        "France Inter", "franceinfo", "France Culture", "France Musique", "FIP", "Mouv'",
        "RTL", "NRJ", "RFM", "Skyrock", "Europe 1", "RMC",
        "Fun Radio", "Nostalgie", "Chérie FM", "Virgin Radio",
    ]
    private let cols = [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)]

    private var cleaned: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var current: String { client.tablet.radio }
    private var listening: Bool { !current.isEmpty && client.player.playing }

    var body: some View {
        ZStack {
            Backdrop()
            ScrollView {
                VStack(spacing: 16) {
                    PageTitle("Radio") { EmptyView() }
                    StatusStrip(client: client)
                    nowPlaying
                    controls
                    LazyVGrid(columns: cols, spacing: 10) {
                        ForEach(stations, id: \.self) { n in
                            stationButton(n)
                        }
                    }
                    other
                    if !client.radioMsg.isEmpty {
                        Label(client.radioMsg, systemImage: "exclamationmark.circle.fill")
                            .font(.callout).foregroundColor(Theme.orange)
                    }
                }
                .padding(.horizontal, 20).padding(.top, 12).padding(.bottom, 24)
            }
        }
    }

    private var nowPlaying: some View {
        HStack(spacing: 14) {
            Image(systemName: "dot.radiowaves.left.and.right")
                .font(.system(size: 24, weight: .semibold)).foregroundColor(listening ? Theme.green : .secondary)
                .frame(width: 48, height: 48)
                .background((listening ? Theme.green : Color.white).opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(listening ? current : "Aucune radio en cours")
                    .font(.system(size: 18, weight: .bold, design: .rounded)).lineLimit(1)
                Text(listening ? "En écoute sur la tablette" : "Choisissez une station")
                    .font(.caption).foregroundColor(.secondary)
            }
            Spacer()
        }
        .padding(16).glass()
    }

    private var controls: some View {
        HStack(spacing: 10) {
            controlButton("backward.end.fill", Theme.blue) { client.previous() }
            controlButton("stop.fill", Theme.accent) { client.stopPlayback() }
            controlButton("forward.end.fill", Theme.blue) { client.next() }
        }
    }

    private func controlButton(_ symbol: String, _ color: Color, action: @escaping () -> Void) -> some View {
        Button {
            Haptic.tap()
            action()
        } label: {
            Image(systemName: symbol).font(.system(size: 24, weight: .semibold)).foregroundColor(color)
                .frame(maxWidth: .infinity).padding(.vertical, 18).glass(20)
        }
        .buttonStyle(PressStyle())
    }

    private func stationButton(_ n: String) -> some View {
        let on = listening && current.lowercased() == n.lowercased()
        return Button {
            Haptic.tap()
            client.playRadio(n)
        } label: {
            Text(n).font(.system(size: 15, weight: .semibold, design: .rounded))
                .foregroundColor(on ? .white : .primary).lineLimit(1)
                .frame(maxWidth: .infinity).padding(.vertical, 14)
                .background(on ? Theme.accent : Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(PressStyle())
    }

    private var other: some View {
        VStack(spacing: 12) {
            TextField("Autre radio (nom)", text: $query)
                .padding(14)
                .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .submitLabel(.send)
                .onSubmit { send() }
            BigButton(title: "Lire cette radio", symbol: "play.fill") { send() }
                .disabled(cleaned.isEmpty)
                .opacity(cleaned.isEmpty ? 0.5 : 1)
        }
        .padding(16).glass()
    }

    private func send() {
        guard !cleaned.isEmpty else { return }
        client.playRadio(cleaned)
        query = ""
    }
}
