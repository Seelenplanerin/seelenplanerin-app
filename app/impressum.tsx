import { ScrollView, Text, View, TouchableOpacity, StyleSheet, Linking } from "react-native";
import { router } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { openSeelenplanerinUrl } from "@/lib/open-owned-url";
import { C } from "@/components/seelen-design";

export default function ImpressumScreen() {
  return (
    <ScreenContainer edges={["top", "bottom", "left", "right"]} containerClassName="bg-[#F4E6E2]" style={s.page}>
      <View style={s.frame}>
        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
            <Text style={s.backText}>← Zurück</Text>
          </TouchableOpacity>
          <Text style={s.headerTitle}>Impressum & Datenschutz</Text>
        </View>

        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Impressum */}
          <View style={s.card}>
            <Text style={s.sectionTitle}>Impressum</Text>
            <Text style={s.label}>Angaben gemäß § 5 TMG</Text>

            <Text style={s.subTitle}>Betreiberin</Text>
            <Text style={s.text}>Lara{"\n"}Die Seelenplanerin</Text>

            <Text style={s.subTitle}>Kontakt</Text>
            <TouchableOpacity onPress={() => Linking.openURL("mailto:hallo@dieseelenplanerin.de")}>
              <Text style={[s.text, s.link]}>hallo@dieseelenplanerin.de</Text>
            </TouchableOpacity>

            <Text style={s.subTitle}>Website</Text>
            <TouchableOpacity onPress={() => void openSeelenplanerinUrl("https://dieseelenplanerin.de")}>
              <Text style={[s.text, s.link]}>www.dieseelenplanerin.de</Text>
            </TouchableOpacity>

            <Text style={s.subTitle}>Instagram</Text>
            <TouchableOpacity onPress={() => Linking.openURL("https://www.instagram.com/die.seelenplanerin/")}>
              <Text style={[s.text, s.link]}>@die.seelenplanerin</Text>
            </TouchableOpacity>
          </View>

          {/* Datenschutz */}
          <View style={s.card}>
            <Text style={s.sectionTitle}>Datenschutz</Text>
            <Text style={s.text}>
              Der Schutz deiner persönlichen Daten ist mir sehr wichtig. Diese App verarbeitet deine Daten ausschließlich im Rahmen der geltenden Datenschutz-Grundverordnung (DSGVO).
            </Text>

            <Text style={s.subTitle}>Welche Daten werden erhoben?</Text>
            <Text style={s.text}>
              • Lokale Daten (Journal, Favoriten, Einstellungen) werden nur auf deinem Gerät gespeichert und nicht an Server übertragen.{"\n"}
              • Push-Benachrichtigungen: Wenn du Benachrichtigungen aktivierst, wird ein anonymes Geräte-Token gespeichert.{"\n"}
              • Seelenjournal: Wenn du dich einloggst, werden dein Name und deine E-Mail-Adresse gespeichert, um dir persönliche Inhalte bereitzustellen.
            </Text>

            <Text style={s.subTitle}>Deine Rechte</Text>
            <Text style={s.text}>
              Du hast jederzeit das Recht auf Auskunft, Berichtigung, Löschung und Einschränkung der Verarbeitung deiner Daten. Wende dich dazu an hallo@dieseelenplanerin.de.
            </Text>

            <Text style={s.subTitle}>Vollständige Datenschutzerklärung</Text>
            <TouchableOpacity onPress={() => void openSeelenplanerinUrl("https://dieseelenplanerin.de/datenschutz")}>
              <Text style={[s.text, s.link]}>Datenschutzerklärung auf dieseelenplanerin.de →</Text>
            </TouchableOpacity>
          </View>

          {/* Haftungsausschluss */}
          <View style={s.card}>
            <Text style={s.sectionTitle}>Haftungsausschluss</Text>
            <Text style={s.text}>
              Die Inhalte dieser App dienen der spirituellen Begleitung und Inspiration. Sie ersetzen keine medizinische, psychologische oder therapeutische Beratung. Bei gesundheitlichen Beschwerden wende dich bitte an eine Fachperson.
            </Text>
          </View>

          {/* Urheberrecht */}
          <View style={s.card}>
            <Text style={s.sectionTitle}>Urheberrecht</Text>
            <Text style={s.text}>
              Alle Inhalte dieser App (Texte, Bilder, Rituale, Meditationen) sind urheberrechtlich geschützt und dürfen ohne ausdrückliche Genehmigung nicht vervielfältigt oder weitergegeben werden.
            </Text>
            <Text style={[s.text, s.copyright]}>
              © {new Date().getFullYear()} Die Seelenplanerin. Alle Rechte vorbehalten.
            </Text>
          </View>
        </ScrollView>
      </View>
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.hell },
  frame: { flex: 1, width: "100%", maxWidth: 860, alignSelf: "center", backgroundColor: C.hell },
  scroll: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  header: {
    paddingHorizontal: 22, paddingTop: 20, paddingBottom: 22,
    borderBottomWidth: 1, borderBottomColor: C.puder, backgroundColor: C.hell, gap: 18,
  },
  backBtn: { alignSelf: "flex-start", paddingHorizontal: 15, paddingVertical: 9, minHeight: 40, borderRadius: 99, backgroundColor: C.rosa, justifyContent: "center" },
  backText: { fontFamily: "Jost", fontSize: 14, lineHeight: 21, color: C.bordeaux },
  headerTitle: { fontFamily: "CormorantGaramond", fontSize: 36, lineHeight: 41, color: C.bordeaux },
  card: {
    backgroundColor: C.rosa, borderRadius: 20, padding: 20, marginBottom: 16,
    borderWidth: 1, borderColor: C.puder,
  },
  sectionTitle: { fontFamily: "CormorantGaramond", fontSize: 29, lineHeight: 35, color: C.bordeaux, marginBottom: 12 },
  label: { fontFamily: "Jost-Light", fontSize: 14, lineHeight: 22, color: C.wein, marginBottom: 8 },
  subTitle: { fontFamily: "Jost", fontSize: 16, lineHeight: 24, color: C.bordeaux, marginTop: 20, marginBottom: 6 },
  text: { fontFamily: "Jost-Light", fontSize: 16, color: C.wein, lineHeight: 25 },
  link: { fontFamily: "Jost", color: C.bordeaux, textDecorationLine: "underline", paddingVertical: 6 },
  copyright: { marginTop: 16, fontSize: 14, lineHeight: 22 },
});
