from fnmatch import fnmatchcase
from functools import lru_cache

from django.db import models


class TreeKind(models.IntegerChoices):
    """Species that look alike through the year. The numbers are the positions in
    frontend/src/data/treeKinds.ts, so only add new kinds at the end of both."""

    OTHER = 0  # unknown species, or no strong autumn colour
    YELLOW = 1  # yellow in autumn
    BROWN = 2  # brown in autumn
    RED = 3  # red in autumn
    PURPLE = 4  # dark red leaves all summer
    WHITE_BLOSSOM = 5
    PINK_BLOSSOM = 6
    EVERGREEN = 7  # round crown
    CONIFER = 8  # evergreen with a pointed crown
    BARE_CONIFER = 9  # pointed crown, loses its needles in winter


# Patterns for lower-case species names; * stands for any text. The first match counts,
# so exceptions within a genus come before the genus itself.
RULES = [
    (
        TreeKind.PURPLE,
        "fagus*purp* fagus*atropunicea* fagus*riversii* fagus*rohan* acer*schwedleri* acer*faassen* "
        "acer*royal?red* acer*crimson* acer?palmatum*atropurp* betula*purpurea* carpinus*purpurea* "
        "corylus*purpurea* quercus*purpurea* prunus?cerasifera*nigra* prunus?cerasifera*pissardii*",
    ),
    (
        TreeKind.EVERGREEN,
        "arbutus* buxus* choisya* elaeagnus?ebbingei* eriobotrya* ilex* leucothoe* ligustrum* "
        "magnolia?grandiflora* mahonia* nandina* olea* osmanthus* photinia* pinus* podocarpus* "
        "prunus?laurocerasus* prunus?lusitanica* quercus?ilex* quercus?suber* quercus?turneri* "
        "rhododendron* sarcococca* taxus* trachycarpus*",
    ),
    (
        TreeKind.CONIFER,
        "abies* araucaria* calocedrus* cedrus* cephalotaxus* chamaecyparis* cryptomeria* cunninghamia* "
        "cupressocyparis* cupressus* juniperus* picea* platycladus* pseudotsuga* sciadopitys* sequoia* "
        "thuja* thujopsis* torreya* tsuga*",
    ),
    (TreeKind.BARE_CONIFER, "glyptostrobus* larix* metasequoia* pseudolarix* taxodium*"),
    (
        TreeKind.WHITE_BLOSSOM,
        "magnolia?kobus* magnolia?stellata* magnolia?loebneri* prunus*shirotae* prunus*taihaku*",
    ),
    (
        TreeKind.PINK_BLOSSOM,
        "cercis* crataegus*paul*scarlet* magnolia* malus?floribunda* malus*aldenhamensis* malus*eleyi* "
        "malus*lemoinei* malus*liset* malus*mokum* malus*profusion* malus*rudolph* prunus*accolade* "
        "prunus*pandora* prunus*spire* prunus?sargentii* prunus?serrulata* prunus?subhirtella* tamarix*",
    ),
    (
        TreeKind.WHITE_BLOSSOM,
        "amelanchier* cornus?florida* cornus?kousa* crataegus* davidia* halesia* malus* mespilus* "
        "prunus* pyrus*",
    ),
    (
        TreeKind.RED,
        "acer?freemanii* acer?ginnala* acer?palmatum* acer?rubrum* acer?saccharum* cornus* cotinus* "
        "euonymus* fraxinus*raywood* fraxinus*autumn?purple* liquidambar* nyssa* parrotia* "
        "quercus?coccinea* quercus?palustris* quercus?rubra* rhus* sassafras* sorbus?aucuparia* sorbus?commixta* sorbus*dodong*",
    ),
    (TreeKind.BROWN, "aesculus* castanea* fagus* nothofagus* platanus* quercus*"),
    (
        TreeKind.YELLOW,
        "acer* betula* carpinus* carya* catalpa* celtis* cercidiphyllum* cladrastis* corylus* fraxinus* "
        "ginkgo* gleditsia* gymnocladus* juglans* koelreuteria* laburnum* liriodendron* morus* ostrya* "
        "phellodendron* populus* pterocarya* robinia* salix* sorbus* styphnolobium* tilia* ulmus* zelkova*",
    ),
]


@lru_cache(maxsize=None)  # the register has 300,000 trees but fewer than 2,000 species
def kind_of(species):
    """The TreeKind for a scientific name, such as "Tilia americana"."""
    name = species.lower()
    for kind, patterns in RULES:
        if any(fnmatchcase(name, pattern) for pattern in patterns.split()):
            return kind
    return TreeKind.OTHER
