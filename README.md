# Navnelek-utvidelse

## Form&aring;l

Dette prosjektet er en Chrome-utvidelse laget for &aring; hjelpe trenere og lagledere med raskt &aring; l&aelig;re navnene og ansiktene til lagmedlemmene sine.

N&aring;r man blir med i et nytt lag, kan det v&aelig;re krevende &aring; l&aelig;re alles navn raskt. [Spond](https://spond.com/) er en tjeneste for organisering av idrettslag og aktiviteter, og den viser ofte medlemslister med profilbilder.

I stedet for &aring; studere laglisten manuelt, bruker denne utvidelsen navnene og bildene fra medlemslisten i Spond direkte i nettleseren. Den tilbyr interaktive spill, som bildequiz og flervalg, for &aring; gj&oslash;re det enklere og mer effektivt &aring; l&aelig;re spillernes navn og ansikter.

## Tekniske detaljer

For &aring; slippe &aring; m&aring;tte kartlegge hvordan brukergrensesnittet i Spond fungerer p&aring; nytt, er det samlet litt viktig informasjon om sidestrukturen og arkitekturen til utvidelsen her.

### Arkitektur for utvidelsen
1. **Content script** - Henter medlemsnavn og bilder fra DOM-en i medlemslisten til Spond.
2. **Popup** - Gir rask tilgang og viser en enkel statistikkoversikt.
3. **Spill-overlay** - Et fullskjermsoverlegg som injiseres p&aring; siden og inneholder l&aelig;ringsspillene.
4. **Lagring** - Bruker Chrome-lagring (`chrome.storage.local`) med egne poster per gruppe, slik at medlemslister, skjulte/inkluderte innstillinger og l&aelig;ringsstatistikk holdes adskilt mellom grupper.

### DOM-struktur og scrape-logikk
N&aring;r medlemslisten i Spond hentes ut, brukes disse CSS-selektorene:
- **Medlemsnavn**: `div[name="person-name"]`
- **Profilbilder**: `.MuiAvatar-img` (henter `src`-attributtet)
- **Reservel&oslash;sning ved manglende bilder**: `.MuiAvatar-root` (henter tekstinnholdet, som gir initialene)

## Pakking for Chrome Web Store

Utvidelsen har ingen byggetranspilering, s&aring; publiseringspakken kan lages direkte fra kildefilene.

Kj&oslash;r denne kommandoen fra prosjektroten:

```bash
./scripts/package-extension.sh
```

Skriptet gj&oslash;r f&oslash;lgende:
- verifiserer at n&oslash;dvendige filer finnes
- leser versjonsnummeret fra `manifest.json`
- oppretter en ren zip-fil i `dist/`

Eksempel p&aring; resultat:

```text
dist/spond-name-plugin-chrome-1.0.0.zip
```

Dette er filen som kan lastes opp til Chrome Web Store.
