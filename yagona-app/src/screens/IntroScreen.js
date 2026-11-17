import { useEffect, useRef } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { YagonaLogo } from "../components/ui";
import { type, useStyles } from "../theme";

const easeOut = Easing.bezier(0.16, 1, 0.3, 1);

export default function IntroScreen({ onDone }) {
  const styles = useStyles(makeStyles);
  const screen = useRef(new Animated.Value(1)).current;
  const logo = useRef(new Animated.Value(0)).current;
  const mark = useRef(new Animated.Value(0)).current;
  const line = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.timing(logo, {
        toValue: 1,
        duration: 640,
        easing: easeOut,
        useNativeDriver: true,
      }),
      Animated.parallel([
        Animated.timing(mark, {
          toValue: 1,
          duration: 380,
          easing: easeOut,
          useNativeDriver: true,
        }),
        Animated.timing(line, {
          toValue: 1,
          duration: 440,
          delay: 60,
          easing: easeOut,
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(420),
      Animated.timing(screen, {
        toValue: 0,
        duration: 300,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) onDone();
    });
  }, [onDone, screen, logo, mark, line]);

  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.stage, { opacity: screen }]}>
        <Animated.View
          style={{
            opacity: logo,
            transform: [
              {
                scale: logo.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.94, 1],
                }),
              },
              {
                translateY: logo.interpolate({
                  inputRange: [0, 1],
                  outputRange: [12, 0],
                }),
              },
            ],
          }}
        >
          <YagonaLogo size={132} />
        </Animated.View>
        <Animated.View
          style={[
            styles.wordWrap,
            {
              opacity: mark,
              transform: [
                {
                  translateY: mark.interpolate({
                    inputRange: [0, 1],
                    outputRange: [10, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <Text style={styles.word}>YAGONA</Text>
          <Animated.View style={[styles.line, { transform: [{ scaleX: line }] }]} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const makeStyles = (colors) => ({
  wrap: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  stage: {
    alignItems: "center",
    justifyContent: "center",
  },
  wordWrap: {
    marginTop: 18,
    alignItems: "center",
  },
  word: {
    ...type.caption,
    color: colors.navy,
    letterSpacing: 5,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  line: {
    marginTop: 12,
    width: 32,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.accent,
  },
});
