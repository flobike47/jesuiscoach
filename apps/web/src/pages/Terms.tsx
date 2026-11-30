import { Link } from 'react-router-dom';
import { H2, LegalDivider, LegalPage, List, Mail, OWNER, P, SITE } from '@/components/common/Legal';
import { TERMS_UPDATED_EN, TERMS_UPDATED_FR } from '@/lib/terms';

/**
 * Conditions d'utilisation (page publique, sans connexion). Acceptées une fois
 * par version dans l'app (écran /accepter-conditions) : toute modification du
 * texte change `TERMS_VERSION` (web ET BFF) pour redemander l'accord.
 * Accepter ces conditions ne vaut PAS consentement aux données de santé :
 * celui-ci se donne à part (Profil → Santé), voir la politique de confidentialité.
 */
export default function Terms() {
  return (
    <LegalPage>
      <article lang="fr">
        <h1 className="large-title">Conditions d’utilisation</h1>
        <p className="footnote secondary">Dernière mise à jour : {TERMS_UPDATED_FR}</p>

        <P>
          <strong>Je suis coach</strong> ({SITE}) est une application de coaching vélo pour un petit groupe d’amis, éditée par{' '}
          {OWNER} à titre personnel, gratuite et sans but commercial. En l’utilisant, tu acceptes ces conditions.
        </P>

        <H2>Accès</H2>
        <P>
          On entre dans l’app avec son compte <a href="https://intervals.icu">Intervals.icu</a>, sur invitation d’un coach. Un
          compte est personnel : ne le partage pas, et verrouille l’appareil sur lequel tu restes connecté.
        </P>

        <H2>Santé et sécurité</H2>
        <List
          items={[
            <>
              L’app et ton coach <strong>ne remplacent pas un avis médical</strong>. Avant de commencer ou d’augmenter
              l’entraînement, et dès que tu as un doute sur ta santé, consulte un médecin.
            </>,
            <>
              Tu restes seul juge de ton effort : adapte ou arrête une séance en cas de douleur, de malaise, de fatigue
              inhabituelle, ou si la météo ou la circulation l’imposent. Respecte le code de la route.
            </>,
            <>
              Les valeurs calculées par l’app (charge, forme, zones, puissance pondérée, intensité) sont des estimations, qui
              dépendent de tes capteurs et de ton profil.
            </>,
          ]}
        />

        <H2>Rôle du coach</H2>
        <P>
          Les séances et conseils viennent de ton coach, pas de l’éditeur, qui n’en vérifie pas le contenu. Un coach s’engage
          à n’utiliser les données de ses athlètes que pour les accompagner, à ne pas les transmettre à d’autres, et à
          respecter leurs choix (partage du poids, données de santé).
        </P>

        <H2>Tes engagements</H2>
        <P>
          Donner des informations exactes, ne pas chercher à accéder aux données des autres, ne pas perturber le service ni
          l’utiliser pour autre chose que l’entraînement.
        </P>

        <H2>Le service</H2>
        <P>
          L’app est fournie telle quelle, sans garantie de disponibilité ni d’exactitude. Elle dépend de services tiers
          (Intervals.icu et, si tu le relies, Wahoo) et peut évoluer, s’interrompre ou s’arrêter ; en cas d’arrêt, tu en es
          prévenu à l’avance autant que possible et tes données sont effacées. Dans les limites permises par la loi,
          l’éditeur n’est pas responsable des conséquences d’un entraînement, d’une erreur de calcul ou d’une
          indisponibilité.
        </P>

        <H2>Données personnelles</H2>
        <P>
          Ce que l’app fait de tes données est décrit dans la <Link to="/confidentialite">politique de confidentialité</Link>.
          Accepter ces conditions ne vaut pas accord pour tes données de santé : tu le donnes à part, si tu le souhaites, dans
          Profil → Santé, et tu le retires quand tu veux.
        </P>

        <H2>Fin</H2>
        <P>
          Tu peux supprimer ton compte à tout moment (Réglages → Supprimer mon compte). L’éditeur peut suspendre un compte
          utilisé contrairement à ces conditions.
        </P>

        <H2>Modifications et contact</H2>
        <P>
          Si ces conditions changent, l’app te présente la nouvelle version et te redemande ton accord. Elles relèvent du droit
          français. Une question : <Mail />.
        </P>
      </article>

      <LegalDivider />

      <article lang="en" id="english">
        <h1 className="title-2">Terms of use</h1>
        <p className="footnote secondary">Last updated: {TERMS_UPDATED_EN}</p>

        <P>
          <strong>Je suis coach</strong> ({SITE}) is a cycling coaching app for a small group of friends, published privately by{' '}
          {OWNER}, free of charge and non-commercial. By using it, you accept these terms.
        </P>

        <H2>Access</H2>
        <P>
          You sign in with your <a href="https://intervals.icu">Intervals.icu</a> account, on a coach’s invitation. An account
          is personal: don’t share it, and lock the device you stay signed in on.
        </P>

        <H2>Health and safety</H2>
        <List
          items={[
            <>
              The app and your coach <strong>are not a substitute for medical advice</strong>. Before starting or increasing
              training, and whenever you have doubts about your health, see a doctor.
            </>,
            <>
              You alone judge your effort: adapt or stop a workout in case of pain, feeling unwell, unusual fatigue, or when
              weather or traffic require it. Follow the highway code.
            </>,
            <>
              Values computed by the app (load, form, zones, weighted power, intensity) are estimates that depend on your
              sensors and your profile.
            </>,
          ]}
        />

        <H2>The coach’s role</H2>
        <P>
          Workouts and advice come from your coach, not from the publisher, who does not check their content. A coach agrees
          to use their athletes’ data only to coach them, not to pass it on, and to respect their choices (weight sharing,
          health data).
        </P>

        <H2>Your commitments</H2>
        <P>
          Provide accurate information, don’t try to access other people’s data, don’t disrupt the service or use it for
          anything other than training.
        </P>

        <H2>The service</H2>
        <P>
          The app is provided as is, with no guarantee of availability or accuracy. It relies on third-party services
          (Intervals.icu and, if you connect it, Wahoo) and may change, pause or stop; if it stops, you will be told in advance
          as far as possible and your data will be deleted. To the extent permitted by law, the publisher is not liable for
          the consequences of a workout, a calculation error or downtime.
        </P>

        <H2>Personal data</H2>
        <P>
          What the app does with your data is described in the <Link to="/confidentialite">privacy policy</Link>. Accepting
          these terms is not consent for your health data: you give that separately, if you wish, in Profile → Health, and
          withdraw it whenever you like.
        </P>

        <H2>Ending</H2>
        <P>
          You can delete your account at any time (Settings → Delete my account). The publisher may suspend an account used in
          breach of these terms.
        </P>

        <H2>Changes and contact</H2>
        <P>
          If these terms change, the app shows you the new version and asks for your agreement again. They are governed by
          French law. Questions: <Mail />.
        </P>
      </article>
    </LegalPage>
  );
}
