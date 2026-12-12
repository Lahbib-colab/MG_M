import SwiftUI
import UIKit

private let bg = Color(red: 0.05, green: 0.06, blue: 0.08)
private let card = Color(white: 1, opacity: 0.07)
private let accent = Color(red: 0.86, green: 0.12, blue: 0.16)

private func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }

private func clock(_ ms: Int) -> String {
    let s = max(0, ms / 1000)
    return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, (s % 3600) / 60, s % 60)
                     : String(format: "%d:%02d", s / 60, s % 60)
}

struct ContentView: View {
    @StateObject private var client = SyncClient()
    @AppStorage("host") private var host = ""
    @AppStorage("code") private var code = ""
    @AppStorage("name") private var name = "iPhone"
    @Environment(\.scenePhase) private var phase

    var body: some View {
        ZStack {
            bg.ignoresSafeArea()
            if client.link == .connected || (client.link == .retrying && client.hasSession) {
                ControlView(client: client)
            } else {
                ConnectView(client: client, host: $host, code: $code, name: $name)
            }
        }
        .preferredColorScheme(.dark)
        .onAppear {
            if !host.isEmpty && !code.isEmpty && client.link == .idle {
                client.connect(host: host, code: code, name: name)
            }
        }
        .onChange(of: phase) { p in
            if p == .active { client.resumeIfNeeded() }
        }
    }
}

// MARK: - Écran de connexion

struct ConnectView: View {
    @ObservedObject var client: SyncClient
    @Binding var host: String
    @Binding var code: String
    @Binding var name: String

    private var busy: Bool { client.link == .connecting }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text("MG Remote").font(.largeTitle.bold())
                Text("Contrôle de la tablette arrière")
                    .foregroundColor(.secondary)

                VStack(alignment: .leading, spacing: 14) {
                    field("Adresse de la tablette", "192.168.43.1", text: $host, keyboard: .numbersAndPunctuation)
                    field("Code à 6 chiffres", "123456", text: $code, keyboard: .numberPad)
                    field("Nom de cet iPhone", "iPhone", text: $name, keyboard: .default)
                }
                .padding(16).background(card).cornerRadius(16)

                if case .failed(let why) = client.link {
                    Label(why, systemImage: "exclamationmark.triangle.fill")
                        .foregroundColor(.orange).font(.callout)
                }

                Button {
                    tap()
                    UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
                    client.connect(host: host, code: code, name: name)
                } label: {
                    HStack {
                        if busy { ProgressView().tint(.white) }
                        Text(busy ? "Connexion…" : "Se connecter").bold()
                    }
                    .frame(maxWidth: .infinity).padding(.vertical, 14)
                    .background(accent).foregroundColor(.white).cornerRadius(14)
                }
                .disabled(busy || host.isEmpty || code.count != 6)
                .opacity(busy || host.isEmpty || code.count != 6 ? 0.5 : 1)

                Text("L'adresse et le code s'affichent dans l'application MG de la tablette 1 (Synchronisation). Utilisez le Wi-Fi de la voiture ou le point d'accès de la tablette.")
                    .font(.footnote).foregroundColor(.secondary)
            }
            .padding(20)
        }
    }

    private func field(_ title: String, _ placeholder: String, text: Binding<String>, keyboard: UIKeyboardType) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.caption).foregroundColor(.secondary)
            TextField(placeholder, text: text)
                .keyboardType(keyboard)
                .autocapitalization(.none)
                .disableAutocorrection(true)
                .padding(12).background(Color(white: 1, opacity: 0.08)).cornerRadius(10)
        }
    }
}

// MARK: - Écran de contrôle

struct ControlView: View {
    @ObservedObject var client: SyncClient
    @State private var dragging = false
    @State private var dragValue = 0.0
    @State private var message = ""

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                header
                if client.link == .retrying {
                    Label("Connexion perdue, reconnexion…", systemImage: "wifi.exclamationmark")
                        .foregroundColor(.orange).font(.callout)
                }
                player
                announces
                access
                if !client.feedback.isEmpty {
                    Label(client.feedback, systemImage: "exclamationmark.circle.fill")
                        .foregroundColor(.orange).font(.callout)
                }
                Button("Se déconnecter") { tap(); client.disconnect() }
                    .foregroundColor(.secondary).padding(.top, 8)
            }
            .padding(20)
        }
    }

    // État des appareils
    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("MG Remote").font(.title2.bold())
            HStack(spacing: 8) {
                ForEach(["tablet1", "tablet2"], id: \.self) { role in
                    let on = client.devices.contains { $0.role == role }
                    HStack(spacing: 6) {
                        Circle().fill(on ? Color.green : Color.gray).frame(width: 9, height: 9)
                        Text(role == "tablet1" ? "Tablette 1" : "Tablette 2").font(.footnote)
                    }
                    .padding(.horizontal, 10).padding(.vertical, 6)
                    .background(card).cornerRadius(10)
                }
                Spacer()
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // Lecture
    private var player: some View {
        let dur = Double(client.player.durationMs ?? 0)
        let pos = dragging ? dragValue : Double(client.player.positionMs)
        return VStack(spacing: 14) {
            HStack(spacing: 36) {
                round("gobackward.10", 52) { client.skip(seconds: -10) }
                round(client.player.playing ? "pause.fill" : "play.fill", 78, filled: true) { client.togglePlay() }
                round("goforward.10", 52) { client.skip(seconds: 10) }
            }
            VStack(spacing: 4) {
                Slider(
                    value: Binding(get: { pos }, set: { dragValue = $0 }),
                    in: 0...max(dur, 1),
                    onEditingChanged: { editing in
                        if editing { dragging = true; dragValue = Double(client.player.positionMs) }
                        else { client.seek(ms: Int(dragValue)); dragging = false }
                    }
                )
                .accentColor(accent)
                .disabled(dur <= 0)
                HStack {
                    Text(clock(Int(pos))); Spacer()
                    Text(dur > 0 ? clock(Int(dur)) : "--:--")
                }
                .font(.caption.monospacedDigit()).foregroundColor(.secondary)
            }
            if !client.player.known {
                Text("En attente de l'état du lecteur de la tablette.").font(.caption).foregroundColor(.secondary)
            }
        }
        .padding(16).frame(maxWidth: .infinity).background(card).cornerRadius(16)
    }

    // Annonces et sécurité
    private var announces: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Annonces").font(.headline)
            HStack {
                TextField("Message à annoncer", text: $message)
                    .padding(12).background(Color(white: 1, opacity: 0.08)).cornerRadius(10)
                Button {
                    tap(); client.announce(message); message = ""
                } label: { Image(systemName: "megaphone.fill").padding(12).background(accent).foregroundColor(.white).cornerRadius(10) }
                .disabled(message.trimmingCharacters(in: .whitespaces).isEmpty)
            }
            Button {
                tap(); client.seatbelt()
            } label: {
                Label("Rappel ceinture de sécurité", systemImage: "exclamationmark.triangle.fill")
                    .frame(maxWidth: .infinity).padding(.vertical, 12)
                    .background(Color.orange.opacity(0.25)).foregroundColor(.orange).cornerRadius(10)
            }
        }
        .padding(16).background(card).cornerRadius(16)
    }

    // Accès au contenu
    private var access: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Contenu de la tablette").font(.headline)
            HStack(spacing: 12) {
                Button { tap(); client.permission(true) } label: {
                    Label("Autoriser", systemImage: "lock.open.fill").frame(maxWidth: .infinity).padding(.vertical, 12)
                        .background(Color.green.opacity(0.25)).foregroundColor(.green).cornerRadius(10)
                }
                Button { tap(); client.permission(false) } label: {
                    Label("Bloquer", systemImage: "lock.fill").frame(maxWidth: .infinity).padding(.vertical, 12)
                        .background(Color.red.opacity(0.25)).foregroundColor(.red).cornerRadius(10)
                }
            }
        }
        .padding(16).background(card).cornerRadius(16)
    }

    private func round(_ symbol: String, _ size: CGFloat, filled: Bool = false, action: @escaping () -> Void) -> some View {
        Button { tap(); action() } label: {
            Image(systemName: symbol)
                .font(.system(size: size * 0.42, weight: .semibold))
                .frame(width: size, height: size)
                .background(filled ? accent : Color(white: 1, opacity: 0.1))
                .foregroundColor(.white)
                .clipShape(Circle())
        }
    }
}
