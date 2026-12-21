import { Link } from 'react-router-dom';
import { H2, LegalDivider, LegalPage, List, Mail, OWNER, P, SITE } from '@/components/common/Legal';

/**
 * Politique de confidentialité (page publique, sans connexion), exigée par
 * Intervals.icu pour valider l'app OAuth. Le contenu décrit ce que l'app fait
 * réellement : à mettre à jour (avec la date) dès qu'un traitement change.
 */

const UPDATED_FR = '21 décembre 2026';
const UPDATED_EN = 'December 21, 2026';

export default function Privacy() {
  return (
    <LegalPage>

      <article lang="fr">
        <h1 className="large-title">Politique de confidentialité</h1>
        <p className="footnote secondary">Dernière mise à jour : {UPDATED_FR}</p>

        <P>
          <strong>Je suis coach</strong> ({SITE}) est une application de coaching vélo pour un petit groupe d'amis. Elle affiche
          les sorties, la forme et le calendrier d'entraînement des athlètes à partir de leur compte{' '}
          <a href="https://intervals.icu">Intervals.icu</a>, et permet à leur coach de leur envoyer des séances.
        </P>

        <H2>Responsable du traitement</H2>
        <P>
          {OWNER}, particulier, joignable à <Mail />. L'application est développée et exploitée à titre personnel, sans
          but commercial.
        </P>

        <H2>Données traitées</H2>
        <List
          items={[
            <>
              <strong>Identité Intervals.icu</strong> : identifiant d'athlète et nom, reçus à la connexion.
            </>,
            <>
              <strong>Jeton d'accès Intervals.icu</strong> : chiffré (AES-256-GCM) avant d'être stocké, jamais affiché ni
              journalisé. Il sert uniquement à lire tes sorties, ta forme et ton calendrier, à ajouter ou modifier les
              séances prévues par ton coach, à envoyer les valeurs de ta fiche profil qui ont un équivalent dans
              Intervals.icu, et à ajouter ton ressenti et ton effort perçu à tes sorties.
            </>,
            <>
              <strong>Données d'entraînement lues sur Intervals.icu</strong> : sorties (date, durée, distance, puissance,
              fréquence cardiaque, charge), indicateurs de forme, poids et réglages de ton compte (appareils reliés). Intervals.icu
              reste la source de ces données. L'application garde une copie de chaque sortie : son résumé et ses courbes seconde par seconde
              (puissance, fréquence cardiaque, cadence, vitesse, altitude, distance ; aucune position GPS). Cette copie est
              conservée tant que ton compte existe, puis effacée avec lui. Elle sert à calculer dans l'application la
              puissance pondérée, l'intensité, la charge et la forme, à partir de ton profil. Pour une sortie en
              plusieurs tours, son fichier d'origine (.fit) est lu une fois pour en extraire les tours (durée,
              distance, puissance, cardio, cadence et vitesse moyennes de chacun), gardés avec la sortie ; le
              fichier lui-même, positions GPS comprises, n'est pas conservé. Les autres données lues sont
              en cache temporaire (de quelques minutes à 30 jours au plus), et l'identifiant des sorties déjà notifiées
              est gardé 30 jours.
            </>,
            <>
              <strong>Calendrier et objectifs</strong> : séances (vélo, course, natation, renfo, mobilité… avec leur heure
              facultative, et pour la renfo ou la mobilité une durée et un effort visé), compétitions (priorité, distance,
              objectif), débriefings avec ton coach, notes, jours de repos et objectifs (valeur visée, échéance, note), créés
              dans l'app par toi ou ton coach, ou importés d'Intervals.icu. Ils sont conservés dans l'app tant que ton compte
              existe ; les séances, compétitions, débriefings, notes et jours de repos sont recopiés dans ton calendrier
              Intervals.icu (un débriefing comme une note). La durée et l'effort visés restent dans l'app, comme les objectifs.
            </>,
            <>
              <strong>Ressentis saisis dans l'app</strong> : le ressenti global du jour (après une sortie, ou sans l'accord
              santé) et, si tu le donnes, celui de chaque sortie (humeur, effort perçu, note libre), conservés jusqu'à la
              suppression du compte. Le ressenti et l'effort perçu
              d'une sortie sont aussi ajoutés à cette sortie dans Intervals.icu ; la note reste dans l'app. Un ressenti déjà
              saisi sur la sortie dans Intervals.icu (ou depuis ta montre) est repris tel quel.
            </>,
            <>
              <strong>Profil</strong> : date de naissance, sexe, taille, poids, valeurs physiologiques (FTP, fréquence
              cardiaque maximale, de repos et seuil, VMA) et résultats de tests. À la première connexion, l'app te demande
              ta date de naissance, ton sexe, ta taille, ton poids, ta FTP et ta fréquence cardiaque maximale : sans elles,
              ton coach ne peut calculer ni tes zones, ni ta charge, ni ta puissance rapportée au poids. Les autres valeurs
              sont facultatives. Les valeurs qui ont un équivalent dans Intervals.icu y sont envoyées pour calculer tes
              zones ; une fois envoyées, elles y restent selon ses propres règles.
            </>,
            <>
              <strong>Disponibilités et matériel</strong> : jours et durées d'entraînement, lieu et créneau préférés,
              exceptions (vacances, déplacement), capteur de puissance, ceinture cardio, home trainer, accès piscine. Ces
              données restent dans l'app et ne sont jamais envoyées à Intervals.icu.
            </>,
            <>
              <strong>Données de santé</strong> : blessures et limitations (titre, dates, sports à éviter, note). Elles ne
              sont enregistrées, par toi ou ton coach, que si tu l'as autorisé (Profil → Santé) ; la date de ton accord est
              gardée. Elles sont visibles uniquement par toi et ton coach, jamais transmises à un tiers ni à Intervals.icu.
              Retirer ton accord les efface aussitôt. Celles saisies avant que cet accord existe (30 novembre 2026) sont
              conservées mais ni affichées ni utilisées tant que tu ne l'as pas donné ; elles réapparaissent si tu le
              donnes, et tu peux aussi demander leur effacement.
            </>,
            <>
              <strong>Récupération (onglet Récupération)</strong> : avec ce même accord, l'application lit sur Intervals.icu ta
              HRV, ta fréquence cardiaque au repos et la durée de tes nuits, telles que ta montre les y envoie. Elle en
              calcule un score de récupération, ton besoin et ta dette de sommeil, et une alerte de surmenage. Ces mesures
              ne sont pas enregistrées dans sa base : elles restent en cache temporaire (6 heures au plus), comme les
              autres indicateurs de forme lus. Elles sont visibles uniquement par toi et ton coach. Intervals.icu les
              transmet avec ces autres indicateurs : sans ton accord, l'application les reçoit donc dans ce cache, mais ne
              les utilise ni ne les affiche ; retirer ton accord arrête aussitôt leur utilisation.
            </>,
            <>
              <strong>Ressenti du matin</strong> : jambes, fatigue, stress, humeur et motivation (une réponse de 1 à 4
              chacun) et un mot facultatif pour ton coach. Enregistré dans l'app seulement avec ce même accord santé, il
              sert à adapter le conseil du jour ; il est visible uniquement par toi et ton coach, jamais envoyé à
              Intervals.icu ni à un tiers. Conservé jusqu'à la suppression du compte ; retirer ton accord l'efface aussitôt.
            </>,
            <>
              <strong>Compteur Wahoo</strong>, seulement si tu le relies : ton identifiant Wahoo et les jetons d'accès,
              chiffrés comme celui d'Intervals.icu et jamais affichés, ainsi que la liste des séances envoyées au compteur.
              Les sorties que Wahoo renvoie sont gardées comme les autres (voir plus haut). Tout est effacé quand tu
              déconnectes le compteur ou supprimes ton compte.
            </>,
            <>
              <strong>Notifications</strong> : adresse d'abonnement fournie par ton navigateur (Apple, Google, Mozilla ou
              Microsoft) et type d'appareil, jusqu'à ce que tu les désactives. Si tu as donné l'accord santé, un rappel
              t'invite chaque matin (entre 8 h et 11 h, heure de Paris) à donner ton ressenti, seulement si tu ne l'as pas
              encore fait.
            </>,
            <>
              <strong>Conditions d'utilisation</strong> : version acceptée et date, conservées tant que ton compte existe,
              comme preuve de ton accord.
            </>,
            <>
              <strong>Sessions</strong> : empreinte du jeton de session (jamais le jeton lui-même) et type d'appareil, 90
              jours au plus.
            </>,
            <>
              <strong>Journaux techniques</strong> : adresse IP et requêtes reçues, pour la sécurité et le diagnostic ;
              limités en taille et effacés automatiquement par rotation.
            </>,
          ]}
        />
        <P>
          Aucun mot de passe n'est demandé ni stocké : la connexion passe par Intervals.icu. Aucun cookie n'est utilisé ;
          l'app garde seulement ton jeton de session et tes préférences d'affichage (thème, affichage des courbes, aide à
          l'installation masquée) dans le stockage local de ton navigateur.
        </P>

        <H2>Finalités et base légale</H2>
        <P>
          Les données servent uniquement à faire fonctionner le coaching : afficher ta forme et tes sorties, prévenir ton
          coach d'une nouvelle sortie ou d'une alerte (fatigue, inactivité), te rappeler de donner ton ressenti du matin,
          et synchroniser les séances avec ta montre via Intervals.icu. Base légale :
        </P>
        <List
          items={[
            <>
              <strong>le service de coaching que tu demandes</strong> en connectant ton compte Intervals.icu et en
              acceptant les <Link to="/conditions">conditions d'utilisation</Link> : identité,
              données d'entraînement, calendrier, objectifs, ressenti global et des sorties, et valeurs de profil demandées à la première connexion,
              sans lesquelles l'app ne peut pas fonctionner ;
            </>,
            <>
              <strong>ton consentement explicite</strong>, donné à part et jamais en acceptant les conditions, pour les
              données de santé (blessures et limitations, récupération, ressenti du matin), le partage de l'évolution de ton poids, les valeurs de profil facultatives, le compteur Wahoo et les notifications : tu
              le retires à tout moment en effaçant la donnée, en désactivant l'option ou en supprimant ton compte ;
            </>,
            <>
              <strong>l'intérêt légitime</strong> (sécurité du service) pour les journaux techniques.
            </>,
          ]}
        />
        <P>
          Tu peux arrêter à tout moment : supprimer ton compte efface tout, comme décrit plus bas.
        </P>

        <H2>Qui voit tes données</H2>
        <List
          items={[
            <>
              Toi, et le coach qui t'a invité dans son équipe. Les autres athlètes ne voient pas tes données. Ton coach voit
              tes sorties, ta forme, ton ressenti, ton calendrier, tes objectifs et ta fiche profil (identité, physiologie,
              disponibilités, matériel, blessures). Il peut modifier ta fiche profil, ton calendrier et tes objectifs : la
              dernière modification de ta fiche est signalée (« Modifié par ton coach le… »).
            </>,
            <>
              <strong>Évolution de ton poids</strong> : toi seul vois la courbe de ton poids, sauf si tu autorises ton coach
              à la voir (Profil → Identité → « Partage avec ton coach »). Désactivé par défaut, cet accord se retire à tout
              moment et vaut seulement pour ton coach. Ton poids du jour reste dans ta fiche profil, que ton coach consulte.
            </>,
            <>
              Aucune vente, aucune publicité, aucun outil de mesure d'audience, aucun traitement par intelligence
              artificielle.
            </>,
            <>
              Prestataires techniques : <strong>Intervals.icu</strong> (source des données), <strong>Cloudflare</strong>{' '}
              (acheminement chiffré du trafic vers le serveur), le service de notifications de ton appareil (contenu des
              notifications : nom de l'athlète et résumé de la sortie ou de l'alerte, y compris, pour une alerte de surmenage
              envoyée à l'athlète et à son coach, l'écart de sa HRV et de sa FC au repos à sa normale ; pour l'athlète, nom et date d'une séance
              ou dates d'un repos prescrits par son coach, jamais le motif du repos ; le rappel du ressenti du matin ne
              contient aucune donnée te concernant) et, seulement si tu relies ton compteur
              <strong> Wahoo</strong> directement : Wahoo reçoit tes séances planifiées et te renvoie tes sorties.
            </>,
          ]}
        />

        <H2>Hébergement et sécurité</H2>
        <P>
          L'application et sa base de données sont hébergées sur un serveur personnel de l'éditeur, accessible uniquement
          en HTTPS. Les jetons Intervals.icu sont chiffrés, les sessions ne sont stockées que sous forme d'empreinte, et la
          base est sauvegardée chaque jour (sauvegardes conservées 14 jours).
        </P>

        <H2>Tes droits</H2>
        <P>
          Tu peux demander l'accès à tes données, leur rectification, leur suppression ou leur export, et t'opposer à leur
          traitement, en écrivant à <Mail />. Réponse sous 30 jours. Tu peux aussi supprimer ton compte toi-même (Réglages →
          Supprimer mon compte) : cela efface ton compte, ton jeton, la copie de tes sorties, ton calendrier et tes
          objectifs dans l'app, tes ressentis, ta fiche profil (identité, physiologie, disponibilités, matériel, exceptions,
          blessures), ta connexion Wahoo, tes abonnements aux notifications, tes acceptations des conditions et tes
          accords, et coupe l'accès de l'app à Intervals.icu.
          Ce qui a déjà été envoyé à Intervals.icu (séances, valeurs de profil, ressentis des sorties) y reste selon ses
          propres règles. Les
          sauvegardes, conservées 14 jours, disparaissent ensuite d'elles-mêmes.
        </P>
        <P>
          Tu peux aussi couper l'accès à tout moment depuis Intervals.icu (Settings → Apps) : l'application ne peut alors
          plus lire ni modifier tes données. En cas de désaccord, tu peux saisir la CNIL (
          <a href="https://www.cnil.fr">cnil.fr</a>).
        </P>

        <H2>Modifications</H2>
        <P>Toute modification de cette politique est publiée sur cette page, avec sa date de mise à jour.</P>
      </article>

      <LegalDivider />

      <article lang="en" id="english">
        <h1 className="title-2">Privacy policy</h1>
        <p className="footnote secondary">Last updated: {UPDATED_EN}</p>

        <P>
          <strong>Je suis coach</strong> ({SITE}) is a cycling coaching app for a small group of friends. It shows
          athletes' rides, fitness and training calendar from their <a href="https://intervals.icu">Intervals.icu</a>{' '}
          account, and lets their coach send them workouts.
        </P>

        <H2>Data controller</H2>
        <P>
          {OWNER}, private individual, reachable at <Mail />. The app is built and run privately, on a non-commercial
          basis.
        </P>

        <H2>Data processed</H2>
        <List
          items={[
            <>
              <strong>Intervals.icu identity</strong>: athlete ID and name, received at sign-in.
            </>,
            <>
              <strong>Intervals.icu access token</strong>: encrypted (AES-256-GCM) before storage, never displayed or
              logged. Used only to read your activities, fitness and calendar, to add or update workouts planned by your
              coach, to send the profile values that have an Intervals.icu equivalent, and to add your feeling and perceived
              effort to your activities.
            </>,
            <>
              <strong>Training data read from Intervals.icu</strong>: activities (date, duration, distance, power, heart
              rate, load), fitness metrics, weight and your account settings (linked devices). Intervals.icu remains the
              source of this data. The app keeps
              a copy of each activity: its summary and its second-by-second curves (power, heart rate, cadence, speed,
              altitude, distance; no GPS position). This copy is kept as long as your account exists, then deleted with it.
              It is used to compute, in the app and from your profile, the weighted power, intensity, load and form.
              For an activity with several laps, its original file (.fit) is read once to extract the laps
              (duration, distance and average power, heart rate, cadence and speed of each), kept with the activity;
              the file itself, GPS positions included, is not kept. Other
              data read is kept in temporary cache (from a few minutes up to 30 days), and the IDs of activities already
              notified are kept for 30 days.
            </>,
            <>
              <strong>Calendar and goals</strong>: workouts (ride, run, swim, strength, mobility… with an optional start time,
              and for strength or mobility a duration and a target effort), races (priority, distance, target), debriefs with
              your coach, notes, rest days and goals (target value, due date, note), created in the app by you or your coach,
              or imported from Intervals.icu. They are kept in the app as long as your account exists; workouts, races,
              debriefs, notes and rest days are copied to your Intervals.icu calendar (a debrief as a note). The target duration
              and effort stay in the app, as do goals.
            </>,
            <>
              <strong>Check-ins entered in the app</strong>: the overall daily one (after a ride, or without the health
              consent) and, if you give it, one per activity (mood, perceived effort, free-text note), kept until account
              deletion. An activity's feeling and perceived effort are
              also added to that activity in Intervals.icu; the note stays in the app. A feeling already entered on the
              activity in Intervals.icu (or from your watch) is shown as is.
            </>,
            <>
              <strong>Profile</strong>: date of birth, sex, height, weight, physiological values (FTP, maximum, resting and
              threshold heart rate, maximal aerobic speed (VMA)) and test results. At first sign-in, the app asks for your
              date of birth, sex, height, weight, FTP and maximum heart rate: without them, your coach cannot compute your
              zones, your load or your power-to-weight ratio. The other values are optional. Values that have an equivalent
              in Intervals.icu are sent there to compute your zones; once sent, they stay there under its own rules.
            </>,
            <>
              <strong>Availability and equipment</strong>: training days and durations, preferred place and time slot,
              exceptions (holidays, travel), power meter, heart-rate strap, smart trainer, pool access. This data stays in
              the app and is never sent to Intervals.icu.
            </>,
            <>
              <strong>Health data</strong>: injuries and limitations (title, dates, sports to avoid, note). They are only
              recorded, by you or your coach, if you allowed it (Profile → Health); the date of your consent is kept. They
              are visible only to you and your coach, never passed on to a third party or to Intervals.icu. Withdrawing
              your consent deletes them immediately. Those entered before this consent existed (November 30, 2026) are kept
              but neither shown nor used until you give it; they reappear if you do, and you can also ask for their
              deletion.
            </>,
            <>
              <strong>Recovery (Récupération tab)</strong>: with the same consent, the app reads from Intervals.icu your HRV,
              your resting heart rate and the length of your nights, as your watch sends them there. It computes a recovery
              score, your sleep need and sleep debt, and an overreaching alert. These measurements are not saved in its
              database: they stay in the temporary cache (6 hours at most), like the other fitness indicators read. They
              are visible only to you and your coach. Intervals.icu sends them together with those other indicators: without
              your consent the app therefore receives them in that cache, but neither uses nor shows them; withdrawing your
              consent stops using them immediately.
            </>,
            <>
              <strong>Morning check-in</strong>: legs, fatigue, stress, mood and motivation (an answer from 1 to 4 each)
              and an optional note for your coach. Saved in the app only with the same health consent, it is used to adapt
              the day's advice; it is visible only to you and your coach, never sent to Intervals.icu or to a third party.
              Kept until account deletion; withdrawing your consent deletes it immediately.
            </>,
            <>
              <strong>Wahoo computer</strong>, only if you connect it: your Wahoo user ID and access tokens, encrypted like
              the Intervals.icu one and never displayed, plus the list of workouts sent to the computer. Rides sent back by
              Wahoo are kept like the others (see above). Everything is deleted when you disconnect the computer or delete
              your account.
            </>,
            <>
              <strong>Notifications</strong>: subscription endpoint provided by your browser (Apple, Google, Mozilla or
              Microsoft) and device type, until you turn them off. If you gave the health consent, a reminder invites you
              every morning (between 8 and 11 a.m., Paris time) to give your check-in, only if you have not done so yet.
            </>,
            <>
              <strong>Terms of use</strong>: accepted version and date, kept as long as your account exists, as proof of
              your agreement.
            </>,
            <>
              <strong>Sessions</strong>: a hash of the session token (never the token itself) and device type, 90 days
              maximum.
            </>,
            <>
              <strong>Technical logs</strong>: IP address and requests, for security and troubleshooting; size-limited and
              automatically deleted by rotation.
            </>,
          ]}
        />
        <P>
          No password is requested or stored: sign-in goes through Intervals.icu. No cookies are used; the app only keeps
          your session token and display preferences (theme, chart layout, dismissed install hint) in your browser's local
          storage.
        </P>

        <H2>Purposes and legal basis</H2>
        <P>
          Data is used only to run the coaching features: showing your fitness and rides, notifying your coach of a new
          ride or alert (fatigue, inactivity), reminding you to give your morning check-in, and syncing workouts to your
          watch through Intervals.icu. Legal basis:
        </P>
        <List
          items={[
            <>
              <strong>the coaching service you request</strong> by connecting your Intervals.icu account and accepting the{' '}
              <Link to="/conditions">terms of use</Link>: identity, training
              data, calendar, goals, overall and per-activity check-ins, and the profile values asked for at first sign-in, without which the app
              cannot work;
            </>,
            <>
              <strong>your explicit consent</strong>, given separately and never by accepting the terms, for health data
              (injuries and limitations, recovery, morning check-in), sharing your weight history,
              optional profile values, the Wahoo computer and notifications: you withdraw it at any time by deleting the data,
              turning the option off or deleting your account;
            </>,
            <>
              <strong>legitimate interest</strong> (service security) for technical logs.
            </>,
          ]}
        />
        <P>
          You can stop at any time: deleting your account removes everything, as described below.
        </P>

        <H2>Who can see your data</H2>
        <List
          items={[
            <>
              You, and the coach who invited you to their team. Other athletes cannot see your data. Your coach sees your
              rides, fitness, check-ins, calendar, goals and profile sheet (identity, physiology, availability, equipment,
              injuries). They can change your profile sheet, calendar and goals; the last change to your sheet is shown
              ("Changed by your coach on…").
            </>,
            <>
              <strong>Weight history</strong>: only you can see your weight curve, unless you allow your coach to see it
              (Profile → Identity → "Share with your coach"). Off by default, this permission can be withdrawn at any time
              and only covers your coach. Your current weight stays on your profile sheet, which your coach can view.
            </>,
            <>No selling, no advertising, no analytics, no artificial intelligence processing.</>,
            <>
              Technical providers: <strong>Intervals.icu</strong> (data source), <strong>Cloudflare</strong> (encrypted
              routing of traffic to the server), your device's push notification service (notification content:
              athlete name and a summary of the ride or alert, including, for an overreaching alert sent to the athlete and
              their coach, how far their HRV and resting heart rate are from their usual values; for the athlete, name and date of a workout or dates of a rest
              prescribed by their coach, never the reason for the rest; the morning check-in reminder contains no data about
              you) and, only if you connect your <strong>Wahoo</strong>{' '}
              computer directly: Wahoo receives your planned workouts and sends back your rides.
            </>,
          ]}
        />

        <H2>Hosting and security</H2>
        <P>
          The app and its database run on the publisher's personal server, reachable over HTTPS only. Intervals.icu tokens
          are encrypted, sessions are stored as hashes only, and the database is backed up daily (backups kept 14 days).
        </P>

        <H2>Your rights</H2>
        <P>
          You can request access to, correction, deletion or export of your data, and object to its processing, by writing
          to <Mail />. Answer within 30 days. You can also delete your account yourself (Settings → Delete my account):
          this removes your account, token, the copy of your rides, your calendar and goals in the app, check-ins, profile
          sheet (identity, physiology, availability, equipment, exceptions, injuries), Wahoo connection, notification
          subscriptions, terms acceptances and consents, and revokes the app's access to Intervals.icu. What was already sent to Intervals.icu (workouts,
          profile values, activity feelings) stays there under its own rules. Backups, kept 14 days, then expire on their own.
        </P>
        <P>
          You can also revoke access at any time from Intervals.icu (Settings → Apps): the app can then no longer read or
          change your data. You may lodge a complaint with the French data protection authority, the CNIL (
          <a href="https://www.cnil.fr">cnil.fr</a>).
        </P>

        <H2>Changes</H2>
        <P>Any change to this policy is published on this page with its update date.</P>
      </article>
    </LegalPage>
  );
}
