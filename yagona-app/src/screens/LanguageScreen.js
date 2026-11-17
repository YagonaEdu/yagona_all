import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PrimaryButton, YagonaLogo } from "../components/ui";
import { LANGUAGES } from "../i18n/translations";
import { radius, space, type, useStyles } from "../theme";

export default function LanguageScreen({ onSelect }) {
  const styles = useStyles(makeStyles);
  const [selected, setSelected] = useState("ru");

  const copy = {
    uz: {
      title: "Tilni tanlang",
      lead: "Ilova shu tilda ochiladi.",
      action: "Davom etish",
    },
    ru: {
      title: "Выберите язык",
      lead: "Приложение откроется на этом языке.",
      action: "Продолжить",
    },
    en: {
      title: "Choose your language",
      lead: "The app will open in this language.",
      action: "Continue",
    },
  }[selected];

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.body}>
        <YagonaLogo size={72} />
        <Text style={styles.title}>{copy.title}</Text>
        <Text style={styles.lead}>{copy.lead}</Text>
        <View style={styles.list}>
          {LANGUAGES.map((item) => {
            const active = selected === item.code;
            return (
              <Pressable
                key={item.code}
                onPress={() => setSelected(item.code)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={item.nativeName}
                style={({ pressed }) => [
                  styles.option,
                  active && styles.optionActive,
                  pressed && styles.optionPressed,
                ]}
              >
                <Text style={[styles.optionTitle, active && styles.optionTitleActive]}>
                  {item.nativeName}
                </Text>
                <Text style={styles.optionHint}>{item.englishName}</Text>
              </Pressable>
            );
          })}
        </View>
        <PrimaryButton title={copy.action} onPress={() => onSelect(selected)} />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (colors) => ({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  body: {
    flex: 1,
    paddingHorizontal: space[5],
    paddingTop: space[10],
    maxWidth: 430,
    width: "100%",
    alignSelf: "center",
  },
  title: {
    ...type.h1,
    textAlign: "center",
    marginTop: space[6],
    color: colors.textPrimary,
  },
  lead: {
    ...type.body,
    textAlign: "center",
    color: colors.textSecondary,
    marginTop: space[2],
    marginBottom: space[8],
  },
  list: {
    gap: space[3],
    marginBottom: space[8],
  },
  option: {
    minHeight: 64,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.m,
    backgroundColor: colors.surface,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    justifyContent: "center",
  },
  optionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceElevated,
  },
  optionPressed: {
    opacity: 0.88,
  },
  optionTitle: {
    ...type.h3,
    color: colors.textPrimary,
  },
  optionTitleActive: {
    color: colors.primary,
  },
  optionHint: {
    ...type.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
});
