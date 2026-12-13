/* ==========================================
   CATALOGUE PRODUITS - CALI29
========================================== */

const produits = [

{
    id: "fleur-001",
    nom: "Diamond OG",
    categorie: "fleurs",
    prix: 15.00,
    tarifs: [
        { grammage: 2, prix: 30.00 },
        { grammage: 5, prix: 50.00 },
        { grammage: 10, prix: 80.00 },
        { grammage: 20, prix: 150.00 },
        { grammage: 50, prix: 350.00 }
    ],
    image: "assets/images/diamond.png",
    video: "assets/videos/diamondVid.mp4",
    description: "Profil aromatique boisé et terreux, relevé de notes citronnées.",
    popularite: 10
},



{
    id: "fleur-002",
    nom: "Purple Majesty",
    categorie: "fleurs",
    prix: 15.00,
    tarifs: [
        { grammage: 2, prix: 30.00 },
        { grammage: 5, prix: 60.00 },
        { grammage: 10, prix: 90.00 },
        { grammage: 20, prix: 160.00 },
        { grammage: 50, prix: 360.00 }
    ],
    image: "assets/images/purple.png",
    video: "assets/videos/purpleVid.mp4",
    description: "Notes douces et fruitées, avec une légère touche florale.",
    popularite: 8
},



{
    id: "resine-001",
    nom: "Cherry Slush",
    categorie: "resines",
    prix: 4.00,
    tarifs: [
        { grammage: 10, prix: 40.00 },
        { grammage: 20, prix: 80.00 },
        { grammage: 50, prix: 150.00 },
        { grammage: 100, prix: 250.00 }
    ],
    image: "assets/images/mousse.png",
    video: "assets/videos/royalVid.mp4",
    description: "Résine aux notes fruitées et fraîches, proposée en plusieurs formats.",
    popularite: 10
},



{
    id: "resine-002",
    nom: "Ice Cream Cake 73-160u (Farm hash)",
    categorie: "resines",
    prix: 10.00,
    tarifs: [
        { grammage: 5, prix: 40.00 },
        { grammage: 10, prix: 70.00 },
        { grammage: 20, prix: 130.00 },
        { grammage: 50, prix: 230.00 }
    ],

    // TARIFS PARTICULIERS SELON LA VILLE
    tarifsSpeciaux: [
        {
            ville: "Brest",
            grammage: 10,
            prix: 60.00
        }
    ],

    image: "assets/images/filtre.png",
    video: "assets/videos/rmfvid.mp4",
    description: "Résine aux notes douces et crémeuses, proposée en plusieurs formats.",
    popularite: 8
},

{
    id: "resine-003",
    nom: "Lemon Mint 180-390u (Golden Farms)",
    categorie: "resines",
    prix: 15.00,
    tarifs: [
        { grammage: 2, prix: 30.00 },
        { grammage: 5, prix: 60.00 },
        { grammage: 10, prix: 90.00 },
        { grammage: 20, prix: 170.00 }
    ],


    image: "assets/images/190-390u.png",
    video: "assets/videos/190-390u.mp4",
    description: "Résine aux notes fraîches et citronnées, proposée en plusieurs formats.",
    popularite: 8
},

{
    id: "accessoire-001",
    nom: "Zip",
    categorie: "accessoires",
    prix: 35.00,
    tarifs: [
        { grammage: 0.5, prix: 30.00 },
        { grammage: 1, prix: 50.00 },
        { grammage: 5, prix: 200.00 },
        { grammage: 10, prix: 350.00 },
        { grammage: 20, prix: 630.00 }
    ],
    image: "assets/images/zip.png",
    video: "assets/videos/zipVid.mp4",
    description: "Format compact proposé en plusieurs options.",
    popularite: 10
}

];
