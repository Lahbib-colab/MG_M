import SwiftUI
import UIKit

struct ContentView: View {
    @StateObject private var client = SyncClient()
    @AppStorage("host") private var host = ""
    @AppStorage("code") private var code = ""
    @AppStorage("name") private var name = "iPhone"
    @Environment(\.scenePhase) private var phase

    init() {
        // Barre d'onglets en verre dépoli, comme les barres système d'iOS récent.
        let a = UITabBarAppearance()
        a.configureWithDefaultBackground()
        a.backgroundEffect = UIBlurEffect(style: .systemUltraThinMaterialDark)
        a.backgroundColor = UIColor(white: 0, alpha: 0.15)
        UITabBar.appearance().standardAppearance = a
        UITabBar.appearance().scrollEdgeAppearance = a
    }

    var body: some View {
        ZStack {
            Backdrop()
            if client.link == .connected || (client.link == .retrying && client.hasSession) {
                MainTabs(client: client)
                    .transition(.opacity)
            } else {
                ConnectView(client: client, host: $host, code: $code, name: $name)
                    .transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.25), value: client.hasSession)
        .preferredColorScheme(.dark)
        .tint(Theme.accent)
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

// MARK: - Onglets

struct MainTabs: View {
    @ObservedObject var client: SyncClient

    var body: some View {
        TabView {
            PlayerTab(client: client)
                .tabItem { Label("Lecture", systemImage: "play.circle.fill") }
            LibraryTab(client: client)
                .tabItem { Label("Bibliothèque", systemImage: "rectangle.stack.fill") }
            RadioTab(client: client)
                .tabItem { Label("Radio", systemImage: "dot.radiowaves.left.and.right") }
            AnnouncesTab(client: client)
                .tabItem { Label("Annonces", systemImage: "megaphone.fill") }
            TabletTab(client: client)
                .tabItem { Label("Tablette", systemImage: "ipad.landscape") }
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
    private var ready: Bool { !host.isEmpty && code.count == 6 && !busy }

    var body: some View {
        ScrollView {
            VStack(spacing: 22) {
                hero
                VStack(spacing: 14) {
                    field("Adresse de la tablette", "wifi", "192.168.43.1", text: $host, keyboard: .numbersAndPunctuation)
                    field("Code à 6 chiffres", "number", "123456", text: $code, keyboard: .numberPad)
                    field("Nom de cet iPhone", "iphone", "iPhone", text: $name, keyboard: .default)
                }
                .padding(18).glass()

                if case .failed(let why) = client.link {
                    Label(why, systemImage: "exclamationmark.triangle.fill")
                        .font(.callout).foregroundColor(Theme.orange)
                        .padding(14).frame(maxWidth: .infinity, alignment: .leading)
                        .background(Theme.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                }

                BigButton(title: busy ? "Connexion…" : "Se connecter", symbol: "link", busy: busy) {
                    UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
                    client.connect(host: host, code: code, name: name)
                }
                .disabled(!ready)
                .opacity(ready ? 1 : 0.5)

                Text("L'adresse et le code s'affichent dans l'application MG de la tablette 1 (Synchronisation). Utilisez le Wi-Fi de la voiture ou le point d'accès de la tablette.")
                    .font(.footnote).foregroundColor(.secondary).multilineTextAlignment(.center)
                    .padding(.horizontal, 8)
            }
            .padding(20)
            .padding(.top, 24)
        }
    }

    private var hero: some View {
        VStack(spacing: 12) {
            ZStack {
                RoundedRectangle(cornerRadius: 30, style: .continuous)
                    .fill(LinearGradient(colors: [Theme.accent, Theme.accent.opacity(0.55)], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .frame(width: 96, height: 96)
                    .shadow(color: Theme.accent.opacity(0.5), radius: 24, y: 10)
                Image(systemName: "dot.radiowaves.left.and.right")
                    .font(.system(size: 42, weight: .semibold)).foregroundColor(.white)
            }
            Text("MG Remote").font(.system(size: 34, weight: .bold, design: .rounded))
            Text("Contrôle de la tablette arrière").foregroundColor(.secondary)
        }
    }

    private func field(_ title: String, _ symbol: String, _ placeholder: String, text: Binding<String>, keyboard: UIKeyboardType) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.caption).foregroundColor(.secondary)
            HStack(spacing: 10) {
                Image(systemName: symbol).foregroundColor(.secondary).frame(width: 22)
                TextField(placeholder, text: text)
                    .keyboardType(keyboard)
                    .autocapitalization(.none)
                    .disableAutocorrection(true)
            }
            .padding(14)
            .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
    }
}
