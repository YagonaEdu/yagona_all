import { useState } from "react";
import { Text, View } from "react-native";
import { Card, IconTile, Pill, ProgressBar, Screen, Segmented } from "../../components/ui";
import { formatMoney } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { combine, listPath, useQuery } from "../useQuery";
import { QueryState, personName, statusPill } from "../ui";
import { space, type, useStyles, useTheme } from "../../theme";

export default function OwnerGroupsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const [tab, setTab] = useState("groups");
  const groups = useQuery(listPath("/groups", { ordering: "name" }), { list: true });
  const courses = useQuery(listPath("/courses"), { list: true });
  const staff = useQuery(listPath("/staff"), { list: true });
  const all = combine(groups, courses, staff);
  const courseName = (id) => (courses.data || []).find((c) => String(c.id) === String(id))?.name || "";
  const teacherName = (id) => personName((staff.data || []).find((m) => String(m.id) === String(id))?.user, "");
  const groupList = groups.data || [];
  const courseList = courses.data || [];

  return (
    <Screen title={t("ownGroupsCourses")} onBack={navigation.goBack} refreshing={all.refreshing} onRefresh={all.refresh}>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "groups", label: `${t("ownGroups")}${groups.data ? ` · ${groupList.length}` : ""}` },
          { value: "courses", label: `${t("ownCourses")}${courses.data ? ` · ${courseList.length}` : ""}` },
        ]}
      />

      {tab === "groups" ? (
        <QueryState
          query={all}
          skeletons={4}
          height={110}
          empty={!groupList.length}
          emptyIcon="layers-outline"
          emptyTitle={t("ownNoGroups")}
        >
          <View style={styles.list}>
            {groupList.map((group) => {
              const status = statusPill(t, "group", group.status);
              const filled = group.capacity ? group.active_students / group.capacity : 0;
              const full = Boolean(group.capacity) && group.active_students >= group.capacity;
              return (
                <Card key={group.id} style={styles.card}>
                  <View style={styles.head}>
                    <IconTile icon="layers-outline" tone="blue" size={40} />
                    <View style={styles.flex}>
                      <Text style={styles.title} numberOfLines={1}>
                        {group.name}
                      </Text>
                      <Text style={styles.meta} numberOfLines={1}>
                        {[courseName(group.course), teacherName(group.teacher)].filter(Boolean).join(" · ")}
                      </Text>
                    </View>
                    <Pill label={status.label} tone={status.tone} />
                  </View>
                  <View style={styles.fill}>
                    <Text style={styles.meta}>
                      {t("ownSeats", { count: group.active_students ?? 0, capacity: group.capacity ?? "—" })}
                    </Text>
                    {full ? <Text style={[styles.meta, { color: colors.amber }]}>{t("ownGroupFull")}</Text> : null}
                  </View>
                  {group.capacity ? <ProgressBar value={filled} color={full ? colors.amber : colors.teal} height={6} /> : null}
                </Card>
              );
            })}
          </View>
        </QueryState>
      ) : (
        <QueryState
          query={combine(courses, groups)}
          skeletons={3}
          empty={!courseList.length}
          emptyIcon="book-outline"
          emptyTitle={t("ownNoCourses")}
        >
          <View style={styles.list}>
            {courseList.map((course) => {
              const count = groupList.filter((g) => String(g.course) === String(course.id)).length;
              return (
                <Card key={course.id} style={styles.head}>
                  <IconTile icon="book-outline" tone={course.is_active ? "teal" : "gray"} size={40} />
                  <View style={styles.flex}>
                    <Text style={styles.title} numberOfLines={1}>
                      {course.name}
                    </Text>
                    <Text style={styles.meta} numberOfLines={2}>
                      {[
                        Number(course.price) ? formatMoney(course.price, course.currency, language) : null,
                        t("ownGroupsCount", { count }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                  {course.is_active ? null : <Pill label={t("ownStInactive")} tone="gray" />}
                </Card>
              );
            })}
          </View>
        </QueryState>
      )}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  list: { gap: space[3] },
  card: { gap: space[3] },
  head: { flexDirection: "row", alignItems: "center", gap: space[3] },
  title: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  meta: { ...type.bodySmall, color: c.textSecondary },
  fill: { flexDirection: "row", justifyContent: "space-between" },
});
