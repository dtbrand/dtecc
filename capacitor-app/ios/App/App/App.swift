import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    @State private var showSplash = true

    var body: some Scene {
        WindowGroup {
            ZStack {
                Color.white
                    .ignoresSafeArea()

                CapacitorView()

                if showSplash {
                    DtAnimatedSplashOverlay()
                        .ignoresSafeArea()
                        .transition(.opacity.combined(with: .scale(scale: 1.03)))
                        .zIndex(10)
                }
            }
            .preferredColorScheme(.light)
            .onAppear {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.9) {
                    withAnimation(.easeOut(duration: 0.32)) {
                        showSplash = false
                    }
                }
            }
            .onOpenURL { url in
                SceneDelegateProxy.shared.handle(openURL: url)
            }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                SceneDelegateProxy.shared.handle(userActivity: activity)
            }
        }
    }
}

private struct DtAnimatedSplashOverlay: View {
    @State private var rotateRing = false
    @State private var appear = false
    @State private var barOffset: CGFloat = -90

    var body: some View {
        ZStack {
            RadialGradient(
                gradient: Gradient(colors: [
                    Color(red: 0x2C / 255.0, green: 0x22 / 255.0, blue: 0x14 / 255.0),
                    Color(red: 0x1A / 255.0, green: 0x15 / 255.0, blue: 0x10 / 255.0),
                    Color(red: 0x0F / 255.0, green: 0x0C / 255.0, blue: 0x09 / 255.0),
                ]),
                center: .init(x: 0.5, y: 0.44),
                startRadius: 20,
                endRadius: 420
            )

            VStack(spacing: 0) {
                ZStack {
                    Circle()
                        .stroke(
                            AngularGradient(
                                gradient: Gradient(colors: [
                                    Color(red: 0xD4 / 255.0, green: 0xAF / 255.0, blue: 0x37 / 255.0).opacity(0.0),
                                    Color(red: 0xF5 / 255.0, green: 0xD0 / 255.0, blue: 0x61 / 255.0),
                                    Color(red: 0x8A / 255.0, green: 0x68 / 255.0, blue: 0x1F / 255.0),
                                ]),
                                center: .center
                            ),
                            lineWidth: 3.5
                        )
                        .frame(width: 172, height: 172)
                        .rotationEffect(.degrees(rotateRing ? 360 : 0))

                    Circle()
                        .fill(Color(red: 0x1F / 255.0, green: 0x19 / 255.0, blue: 0x12 / 255.0))
                        .overlay(
                            Circle()
                                .stroke(
                                    Color(red: 0xD4 / 255.0, green: 0xAF / 255.0, blue: 0x37 / 255.0).opacity(0.35),
                                    lineWidth: 1.5
                                )
                        )
                        .frame(width: 142, height: 142)
                        .scaleEffect(appear ? 1.0 : 0.84)

                    Text("DT")
                        .font(.system(size: 46, weight: .bold, design: .serif))
                        .foregroundColor(Color(red: 0xFA / 255.0, green: 0xF5 / 255.0, blue: 0xE8 / 255.0))
                        .tracking(4)
                        .scaleEffect(appear ? 1.0 : 0.78)
                        .opacity(appear ? 1.0 : 0.0)
                }

                Text("DT BRAND'S")
                    .font(.system(size: 22, weight: .bold, design: .serif))
                    .foregroundColor(Color(red: 0xFA / 255.0, green: 0xF5 / 255.0, blue: 0xE8 / 255.0))
                    .tracking(4)
                    .padding(.top, 22)
                    .offset(y: appear ? 0 : 10)
                    .opacity(appear ? 1.0 : 0.0)

                Text("JAI HANUMAN TEX • SURAT")
                    .font(.system(size: 10.5, weight: .bold))
                    .foregroundColor(Color(red: 0xD4 / 255.0, green: 0xAF / 255.0, blue: 0x37 / 255.0))
                    .tracking(2.3)
                    .padding(.top, 6)
                    .offset(y: appear ? 0 : 8)
                    .opacity(appear ? 1.0 : 0.0)

                ZStack(alignment: .leading) {
                    RoundedRectangle(cornerRadius: 999)
                        .fill(Color(red: 0x2B / 255.0, green: 0x23 / 255.0, blue: 0x18 / 255.0))
                        .frame(width: 180, height: 3.5)

                    RoundedRectangle(cornerRadius: 999)
                        .fill(
                            LinearGradient(
                                colors: [
                                    Color(red: 0x8A / 255.0, green: 0x68 / 255.0, blue: 0x1F / 255.0),
                                    Color(red: 0xF5 / 255.0, green: 0xD0 / 255.0, blue: 0x61 / 255.0),
                                    Color(red: 0xD4 / 255.0, green: 0xAF / 255.0, blue: 0x37 / 255.0),
                                ],
                                startPoint: .leading,
                                endPoint: .trailing
                            )
                        )
                        .frame(width: 76, height: 3.5)
                        .offset(x: barOffset)
                }
                .clipShape(Capsule())
                .padding(.top, 28)

                Text("Loading live collection...")
                    .font(.system(size: 11.5))
                    .foregroundColor(Color(red: 0xC9 / 255.0, green: 0xBA / 255.0, blue: 0x97 / 255.0))
                    .tracking(0.6)
                    .padding(.top, 12)
            }
        }
        .onAppear {
            withAnimation(.spring(response: 0.5, dampingFraction: 0.72)) {
                appear = true
            }
            withAnimation(.linear(duration: 2.2).repeatForever(autoreverses: false)) {
                rotateRing = true
            }
            withAnimation(.easeInOut(duration: 1.05).repeatForever(autoreverses: false)) {
                barOffset = 180
            }
        }
    }
}
