# Spectrumfiguur

Legt UV-Vis- of FTIR-spectra over elkaar, zet labels bij de pieken en maakt er een figuur van voor je verslag of presentatie. Voor studenten en laboranten die geen zin hebben om dat in Excel na te bouwen.

*English: overlays UV-Vis or FTIR spectra, labels the peaks and exports a figure for a report or slide. Use the English button at the top right.*

## Gebruiken

1. Download `Spectrum-Figure-Maker.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser.
3. Sleep je meetbestanden in het venster, of kopieer kolommen uit Excel en plak ze.

Installeren is niet nodig. Op het startscherm staan twee verzonnen voorbeelden.

## Wat het kan

- Spectra over elkaar leggen of onder elkaar schuiven, met eigen namen en kleuren
- Pieken zoeken en labelen; met een klik zet je een label erbij of haal je het weg
- Omrekenen tussen transmissie en absorbantie, en tussen nm, µm en cm⁻¹
- Basislijn corrigeren: laagste waarde op 0, op 0 bij een x-waarde, door punten die je in de figuur aanklikt, of met een elastiek onder het spectrum. Je kunt de lijn eerst bekijken voordat die wordt verrekend.
- Een verschilspectrum maken van twee spectra, met een factor (A − factor × B)
- Spectra op dezelfde hoogte schalen
- Opslaan als PNG (300 of 600 dpi) of SVG, op de juiste maat voor een pagina of dia
- Een bijschrift maken dat elke bewerking noemt, en de pieken en bewerkte spectra als CSV

## Welke bestanden

| Bestand | Getest met |
| --- | --- |
| CSV en tekst, ook met decimale komma | nagemaakte exports in de stijl van Cary, UVProbe en Excel, en enkele openbare bestanden |
| JCAMP-DX (`.jdx`, `.dx`) | openbare bestanden; begin-, hoogste en laagste waarde vergeleken met die in het bestand |
| Thermo OMNIC (`.spa`) | openbare bestanden |
| PerkinElmer (`.sp`) | één openbaar bestand; eindwaarden vergeleken met de documentatie van specio |
| Bruker OPUS (`.0`, `.1`) | openbare bestanden; hoogste en laagste waarde worden bij elk bestand gecontroleerd |
| GRAMS (`.spc`) | openbare bestanden |

Excel-bestanden (`.xlsx`) en de eigen bestanden van Cary (`.dsw`, `.bsw`) worden niet gelezen. Exporteer die als CSV.

## Internet en updates

Je bestanden blijven op je eigen computer. Zodra je een bestand opent, blokkeert de browser elke verbinding. Het programma kijkt hoogstens één keer per dag bij GitHub of er een nieuwe versie is; uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt het zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

## Waar je op moet letten

- Een pieklabel staat op een meetpunt. Er wordt niet tussen meetpunten geschat.
- Een piek die als schouder in een andere piek zit, moet je zelf aanklikken.
- Basislijncorrectie en schalen veranderen de piekhoogte. Gebruik voor concentraties de gemeten absorbantie.
- Een verschilspectrum wordt berekend na basislijncorrectie en schalen, en alleen in absorbantie of een signaal. Verschillen de meetpunten, dan wordt lineair geïnterpoleerd. Een kleine verschuiving in x geeft ook een piek met een dal ernaast.
- Noemt een bestand geen eenheid, dan schat het programma die en staat dat erbij.
- Het programma herkent geen stoffen en is niet gevalideerd voor zaakonderzoek.
- Getest in Chromium, niet in Firefox en Safari. De uitkomsten zijn niet naast die van meetsoftware gelegd.

## Bronnen

- JCAMP-DX: [McDonald en Wilks, Applied Spectroscopy 42 (1988) 151–162](https://iupac.org/wp-content/uploads/2021/08/JCAMP-DX_IR_1988.pdf)
- Indeling van binaire bestanden, bestudeerd in: [SpectroChemPy](https://github.com/spectrochempy/spectrochempy) (`.spa`), [specio](https://github.com/paris-saclay-cds/specio) (`.sp`), [spc](https://github.com/rohanisaac/spc) (`.spc`) en [opusreader2](https://github.com/pierreroudier/opusreader2) (OPUS). De code hier is zelf geschreven.
- Prominentie van pieken: [SciPy](https://docs.scipy.org/doc/scipy/reference/generated/scipy.signal.peak_prominences.html)

## Voor ontwikkelaars

Geschreven in JavaScript, omdat het programma dan zonder installatie in elke browser opent en bestanden niet hoeft te versturen. Er zijn geen dependencies. `read.js` leest de bestanden, `calc.js` rekent, `figure.js` tekent, `app.js` is het scherm, `text.js` bevat de teksten en `example.js` de verzonnen voorbeelden. De bestanden die met `kit` beginnen komen uit [tool-starter](https://github.com/svgbml/tool-starter).

```
node --test       # tests
node build.js     # maakt dist/Spectrum-Figure-Maker.html
node look.js      # opent het programma in een browser en maakt schermafbeeldingen (heeft Playwright nodig)
```

Nieuwe versie uitbrengen: verhoog `version` in `tool.js` en start bij *Actions* de workflow *Release*. Die maakt de release en zet het programma op de branch `program`, waar de updater kijkt. De updater werkt alleen als de repository openbaar is.
